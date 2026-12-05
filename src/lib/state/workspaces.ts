import { get, writable } from 'svelte/store';
import { useNostrStore } from '#src/stores/nostrStore.svelte.ts';
import { useChatStore } from '#src/stores/chatStore.svelte.ts';
import { useRelayStore } from '#src/stores/relayStore.ts';
import {
  directory,
  desiredMembers,
  emptyPersonal,
  isKey,
  type Directory,
  type Personal,
  type Presence,
  type Access,
} from '#src/stores/nostr/workspace.ts';
import type { Chat } from '#src/types/chat.ts';
import { refreshAndroidRelayNotificationListener } from '#src/services/androidRelayNotificationService.ts';
import { setQuiet } from '#src/utils/workspaceQuiet.ts';

export const rooms = writable<Record<string, Directory>>({});
export const preferences = writable<Personal>(emptyPersonal());
export const activeSpace = writable('');
export const workspaceNotice = writable('');
export const signals = writable<Record<string, Presence>>({});
export const attachment = writable<{ id: string; file: File } | undefined>();
export const panel = writable('');
export const threadId = writable('');
export const recentSearches = writable<string[]>([]);
export const enabled = writable(false);
export const accountKey = () => useNostrStore().getLoggedInPublicKeyHex() ?? '';
const storageKey = (account: string) => 'anagram.workspaces.' + account;
export function selectSpace(id: string) {
  if (id !== get(activeSpace)) recentSearches.set([]);
  panel.set('');
  attachment.set(undefined);
  enabled.set(true);
  activeSpace.set(id);
  localStorage.setItem(storageKey(accountKey()), id);
}
export function exitSpace() {
  recentSearches.set([]);
  panel.set('');
  attachment.set(undefined);
  enabled.set(false);
  activeSpace.set('');
  localStorage.setItem(storageKey(accountKey()), 'all');
}
let generation = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let revision = 0;
let dirty = false;
let writing = Promise.resolve();
function install(p: Personal) {
  preferences.set(p);
  if (setQuiet(p.quiet)) void refreshAndroidRelayNotificationListener().catch(report);
}
function report(error: unknown) {
  workspaceNotice.set(error instanceof Error ? error.message : String(error));
}
export function startAccount(account: string) {
  recentSearches.set([]);
  attachment.set(undefined);
  threadId.set('');
  generation++;
  dirty = false;
  revision = 0;
  writing = Promise.resolve();
  clearTimeout(timer);
  rooms.set({});
  signals.set({});
  preferences.set(emptyPersonal());
  workspaceNotice.set('');
  panel.set('');
  const id = localStorage.getItem(storageKey(account));
  enabled.set(!!account && id !== 'all');
  activeSpace.set(id === 'all' ? '' : (id ?? ''));
}
export function observe(account: string, chats: Chat[]) {
  const token = generation;
  const ids = new Set(chats.filter((c) => c.type === 'group').map((c) => c.publicKey));
  rooms.update((all) => Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id))));
  return useNostrStore().workspace.watch(
    account,
    chats,
    (d) => {
      if (token === generation) rooms.update((all) => ({ ...all, [d.id]: d }));
    },
    (p) => {
      if (token === generation && !dirty) install(p);
    },
    report,
    (id) => {
      if (token === generation)
        rooms.update((all) => {
          const next = { ...all };
          delete next[id];
          return next;
        });
    },
  );
}
export function savePreferences(p: Personal, delay = 0) {
  install(p);
  dirty = true;
  revision++;
  clearTimeout(timer);
  if (delay) {
    timer = setTimeout(() => void flushPreferences().catch(report), delay);
    return Promise.resolve();
  }
  return flushPreferences();
}
export function flushPreferences() {
  const token = generation,
    account = accountKey();
  const run = async () => {
    if (token !== generation || !dirty) return;
    const version = revision;
    await useNostrStore().workspace.savePersonal(account, get(preferences));
    if (token === generation && revision === version) dirty = false;
  };
  const operation = writing.then(run);
  writing = operation.catch(report);
  return operation;
}
export function saveDraft(id: string, text: string) {
  if (!isKey(id)) return;
  const p = get(preferences);
  if ((p.drafts[id] ?? '') === text) return;
  const drafts = { ...p.drafts };
  if (text) drafts[id] = text;
  else delete drafts[id];
  void savePreferences({ ...p, drafts }, 800);
}
export const toggle = (list: string[], key: string) =>
  list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
export async function resolveKeys(input: string) {
  const keys = new Set<string>();
  for (const value of input.split(/[\s,]+/).filter(Boolean)) {
    const key = (await useNostrStore().resolveIdentifier(value)).normalizedPubkey;
    if (!isKey(key)) throw new Error('Invalid member: ' + value);
    keys.add(key);
  }
  return [...keys];
}
function same(a: string[], b: string[]) {
  return a.length === b.length && a.every((k) => b.includes(k));
}
export async function saveRoom(room: Directory, creating = false) {
  const account = accountKey();
  await useNostrStore().workspace.saveDirectory(account, room, creating);
  if (account !== accountKey()) throw new Error('Account changed.');
  rooms.update((all) => ({ ...all, [room.id]: room }));
}
export async function register(
  id: string,
  name: string,
  about: string,
  access: Access,
  parent?: Directory,
) {
  const owner = accountKey();
  const state = (await useNostrStore().groupRecovery.current(id)).recovery_state!;
  if (get(rooms)[id]) throw new Error('This group already has a directory.');
  if (parent && access !== 'shared' && state.members.some((k) => !parent.members.includes(k)))
    throw new Error(
      'This group has outside members. Use a shared channel or review its membership first.',
    );
  const room = directory(
    {
      id,
      name,
      about,
      access,
      owner,
      channels: [],
      members: state.members,
      writers: [],
      teams: {},
      pins: [],
      relays: state.relays,
    },
    id,
  );
  await saveRoom(room, true);
  if (parent) await attach(parent, room);
  return room;
}
export async function createRoom(
  phrase: string,
  name: string,
  about: string,
  access: Access,
  parent?: Directory,
) {
  if (!name.trim()) throw new Error('Enter a name.');
  const nostr = useNostrStore();
  const result = await nostr.createGroupChat({
    recoveryPhrase: phrase,
    name: name.trim(),
    about,
    relayUrls: parent?.relays.length ? parent.relays : useRelayStore().relays,
  });
  const id = result.groupPublicKey;
  // Workspace titles and channel descriptions belong inside the encrypted directory.
  await useChatStore().reload();
  return register(id, name.trim(), about, access, parent);
}
export async function attach(parent: Directory, room: Directory) {
  if (room.id === parent.id || room.access === 'workspace') throw new Error('Choose a channel.');
  if (parent.channels.includes(room.id)) return;
  if (
    room.access !== 'shared' &&
    Object.values(get(rooms)).some((d) => d.channels.includes(room.id))
  )
    throw new Error('Only shared channels can belong to multiple workspaces.');
  if (room.access === 'internal' && room.members.some((k) => !parent.members.includes(k)))
    throw new Error('Review outside members before linking this channel.');
  if (room.access !== 'shared' && room.owner !== parent.owner)
    throw new Error('Only shared channels can have another owner.');
  if (room.access === 'private' && room.members.some((k) => !parent.members.includes(k)))
    throw new Error('Private channel members must belong to this workspace.');
  const next = { ...parent, channels: [...parent.channels, room.id] };
  await saveRoom(next);
  if (room.access === 'internal') await changeMembers(next, next.members);
}
export interface MembershipPlan {
  before: Directory[];
  after: Directory[];
}
export function membershipPlan(
  root: Directory,
  members: string[],
  all: Record<string, Directory>,
): MembershipPlan {
  const next = [...new Set([root.owner, ...members])];
  const before: Directory[] = [];
  const after: Directory[] = [];
  for (const id of [...root.channels, root.id]) {
    const d = all[id];
    if (!d) throw new Error('Load all channel directories before editing membership.');
    if (d.access === 'shared' && id !== root.id) continue;
    if (d.owner !== root.owner) throw new Error('Channel ownership differs.');
    const target = id === root.id ? next : desiredMembers(d, root.members, next);
    if (id !== root.id && same(target, d.members)) continue;
    before.push(d);
    after.push({
      ...d,
      members: target,
      writers: d.writers.length
        ? [d.owner, ...d.writers.filter((k) => k !== d.owner && target.includes(k))]
        : [],
      teams: Object.fromEntries(
        Object.entries(d.teams).map(([name, keys]) => [
          name,
          keys.filter((k) => target.includes(k)),
        ]),
      ),
    });
  }
  return { before, after };
}
let updating = false;
export async function changeMembers(root: Directory, members: string[]) {
  if (get(preferences).pending) throw new Error('Finish the pending membership update first.');
  const pending = membershipPlan(root, members, get(rooms));
  await savePreferences({ ...get(preferences), pending });
  await resumeMembers();
}
export async function resumeMembers() {
  if (updating) throw new Error('Membership update already running.');
  const account = accountKey(),
    nostr = useNostrStore();
  updating = true;
  try {
    await flushPreferences();
    while (get(preferences).pending) {
      const { before, after } = get(preferences).pending!;
      const old = before[0],
        room = after[0];
      if (!room || room.owner !== account || old.id !== room.id || account !== accountKey())
        throw new Error('Invalid pending membership update.');
      const secret = await nostr.groupRecovery.current(room.id);
      const actual = secret.recovery_state!.members;
      if (!same(actual, old.members) && !same(actual, room.members))
        throw new Error('Membership changed on another device. Review the group before retrying.');
      const result = await nostr.publishGroupMemberChanges(
        room.id,
        room.members,
        [],
        secret.recovery_state_id,
      );
      if (result.failedMemberPubkeys.length)
        throw new Error('Some invitations were not delivered. Retry membership sync.');
      await saveRoom(room);
      await savePreferences({
        ...get(preferences),
        pending: after.length > 1 ? { before: before.slice(1), after: after.slice(1) } : undefined,
      });
    }
  } finally {
    updating = false;
    await useChatStore().reload();
  }
}
export function listenPresence(chat: Chat) {
  let stopped = false;
  let session:
    Awaited<ReturnType<ReturnType<typeof useNostrStore>['workspace']['presence']>> | undefined;
  let lastTyping = 0;
  const send = (typing = false) => {
    const status = get(preferences).status;
    if (status !== 'hidden' || announced)
      void session?.send(status, typing && status !== 'hidden').catch(report);
    announced = status !== 'hidden';
  };
  let announced = false;
  signals.set({});
  void useNostrStore()
    .workspace.presence(accountKey(), chat, (p) => {
      if (!stopped && get(rooms)[chat.publicKey]?.members.includes(p.author))
        signals.update((all) => ({ ...all, [p.author]: p }));
    })
    .then((s) => {
      if (stopped) s.close();
      else {
        session = s;
        send();
      }
    })
    .catch(report);
  const interval = setInterval(() => send(), 25000);
  const expire = setInterval(
    () =>
      signals.update((all) =>
        Object.fromEntries(Object.entries(all).filter(([, p]) => Date.now() - p.time < 55000)),
      ),
    2000,
  );
  return {
    send,
    typing() {
      if (Date.now() - lastTyping > 2500) {
        lastTyping = Date.now();
        send(true);
      }
    },
    stop() {
      stopped = true;
      session?.close();
      clearInterval(interval);
      clearInterval(expire);
      signals.set({});
    },
  };
}
