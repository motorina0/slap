import type { ChannelNotificationRules } from '#src/utils/workspaceNotifications.ts';
import type { Chat } from '#src/types/chat.ts';
import { cacheWorkspaceEvent, readWorkspaceCache } from '#src/services/workspaceCache.ts';
import type NostrClient from '#src/lib/nostr/client.ts';
import {
  ClientEvent,
  NostrPrivateKeySigner,
  NostrRelaySet,
  type NostrSigner,
} from '#src/lib/nostr/client.ts';
import { resolveCurrentGroupChatEpochEntryValue } from './valueUtils.ts';
import type { GroupIdentitySecretContent } from './types.ts';

export type Access = 'workspace' | 'internal' | 'private' | 'shared';
export interface Directory {
  id: string;
  name: string;
  about: string;
  owner: string;
  access: Access;
  channels: string[];
  members: string[];
  writers: string[];
  teams: Record<string, string[]>;
  pins: string[];
  relays: string[];
  topic?: string;
  notes?: string;
  archived?: boolean;
  bookmarks?: { title: string; url: string }[];
}
export interface Personal {
  pending?: { before: Directory[]; after: Directory[] };
  favorites: string[];
  categories: Record<string, string>;
  saved: string[];
  followed?: string[];
  channelAlerts?: ChannelNotificationRules;
  unreadFrom?: Record<string, string>;
  reminders?: Record<string, { chat: string; at: string }>;
  drafts: Record<string, string>;
  threadDrafts?: Record<string, string>;
  quiet: boolean;
  status: 'online' | 'away' | 'busy' | 'hidden';
  statusText?: string;
}
export const emptyPersonal = (): Personal => ({
  favorites: [],
  categories: {},
  saved: [],
  drafts: {},
  quiet: false,
  status: 'hidden',
});
export const isKey = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const keys = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(isKey) && new Set(v).size === v.length;
const record = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string');
export function bookmarkUrl(value: string) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Enter a web link without embedded credentials.');
  return url.href;
}
export function directory(value: unknown, id: string): Directory {
  const d = value as Directory;
  if (
    !d ||
    d.id !== id ||
    !isKey(id) ||
    !isKey(d.owner) ||
    typeof d.name !== 'string' ||
    !d.name.trim() ||
    typeof d.about !== 'string' ||
    !['workspace', 'internal', 'private', 'shared'].includes(d.access) ||
    !keys(d.members) ||
    !d.members.includes(d.owner) ||
    !keys(d.channels) ||
    !keys(d.writers) ||
    !keys(d.pins) ||
    !record(d.teams) ||
    !Object.values(d.teams).every(keys) ||
    !strings(d.relays) ||
    (d.topic !== undefined && typeof d.topic !== 'string') ||
    (d.notes !== undefined && (typeof d.notes !== 'string' || d.notes.length > 4000)) ||
    (d.archived !== undefined &&
      (typeof d.archived !== 'boolean' || (d.archived && d.access === 'workspace'))) ||
    (d.bookmarks !== undefined &&
      (!Array.isArray(d.bookmarks) ||
        d.bookmarks.length > 30 ||
        !d.bookmarks.every(
          (b) =>
            b &&
            typeof b.title === 'string' &&
            b.title.trim() &&
            typeof b.url === 'string' &&
            bookmarkUrl(b.url),
        ))) ||
    !d.relays.every((url) => /^wss?:\/\//.test(url))
  )
    throw new Error('Invalid workspace directory.');
  return d;
}
export function personal(value: unknown): Personal {
  const p = value as Personal;
  if (
    !p ||
    !keys(p.favorites) ||
    !strings(p.saved) ||
    (p.followed !== undefined && !keys(p.followed)) ||
    (p.unreadFrom !== undefined &&
      (!record(p.unreadFrom) ||
        !Object.entries(p.unreadFrom).every(([chat, event]) => isKey(chat) && isKey(event)))) ||
    (p.channelAlerts !== undefined &&
      (!record(p.channelAlerts) ||
        !Object.entries(p.channelAlerts).every(
          ([id, mode]) => isKey(id) && ['mentions', 'muted'].includes(mode),
        ))) ||
    (p.reminders !== undefined &&
      (!record(p.reminders) ||
        !Object.entries(p.reminders).every(
          ([id, r]) =>
            isKey(id) &&
            r &&
            isKey(r.chat) &&
            typeof r.at === 'string' &&
            Number.isFinite(Date.parse(r.at)),
        ))) ||
    typeof p.quiet !== 'boolean' ||
    (p.statusText !== undefined &&
      (typeof p.statusText !== 'string' || p.statusText.length > 80)) ||
    !['online', 'away', 'busy', 'hidden'].includes(p.status) ||
    ![p.categories, p.drafts, p.threadDrafts === undefined ? {} : p.threadDrafts].every(
      (dict) =>
        record(dict) && Object.entries(dict).every(([k, v]) => isKey(k) && typeof v === 'string'),
    )
  )
    throw new Error('Invalid workspace preferences.');
  if (p.pending) {
    const { before, after } = p.pending;
    if (
      !Array.isArray(before) ||
      !Array.isArray(after) ||
      before.length !== after.length ||
      !before.length
    )
      throw new Error('Invalid membership update.');
    for (const d of [...before, ...after]) directory(d, d.id);
  }
  return p;
}
export function visibleAuthor(room: Directory, author: string) {
  return !room.writers.length || author === room.owner || room.writers.includes(author);
}
export function canPost(room: Directory, author: string) {
  return !room.archived && room.members.includes(author) && visibleAuthor(room, author);
}
export function desiredMembers(room: Directory, before: string[], after: string[]) {
  if (room.access === 'shared') return room.members;
  if (room.access === 'private')
    return room.members.filter((k) => !before.includes(k) || after.includes(k));
  return after;
}
export function expandMentions(
  text: string,
  workspace: Directory,
  room: Directory,
  online: string[],
  encode: (key: string) => string,
) {
  return text.replace(/(^|\s)@([\w-]+)(?![\w-])/g, (original, prefix, name) => {
    const targets =
      name === 'channel'
        ? room.members
        : name === 'here'
          ? online
          : Object.hasOwn(workspace.teams, name)
            ? workspace.teams[name]
            : undefined;
    if (!targets) return original;
    const mentions = targets.filter((key) => room.members.includes(key)).map(encode);
    return prefix + '@' + name + (mentions.length ? ' ' + mentions.join(' ') : '');
  });
}
const DIRECTORY = 'anagram-workspace-v1';
const PERSONAL = 'anagram-workspace-personal-v1';
const SIGNAL = 20078;
export interface Presence {
  group: string;
  author: string;
  status: string;
  typing: boolean;
  text?: string;
  time: number;
}
type Dependencies = {
  client: NostrClient;
  account: () => string | null;
  signer: () => Promise<NostrSigner>;
  decrypt: (value: string) => Promise<string | null>;
  relays: () => string[];
  current: (id: string) => Promise<GroupIdentitySecretContent>;
};
export function workspaceTransport(deps: Dependencies) {
  const { client } = deps;
  const versions = new Map<string, { time: number; id: string }>();
  const address = (event: ClientEvent) => event.pubkey + ':' + event.tagValue('d');
  function remember(account: string, event: ClientEvent, cache = true) {
    const key = account + ':' + address(event);
    const old = versions.get(key);
    if (
      old &&
      (old.time > event.created_at || (old.time === event.created_at && old.id < event.id))
    )
      return false;
    versions.set(key, { time: event.created_at, id: event.id });
    if (cache && old?.id !== event.id)
      void cacheWorkspaceEvent(account, address(event), event.rawEvent()).catch(() => {
        // Storage quotas and private browsing can disable offline access.
      });
    return true;
  }
  function check(account: string) {
    if (!account || deps.account() !== account) throw new Error('Account changed.');
  }
  async function identity(account: string) {
    check(account);
    const signer = await deps.signer();
    if ((await signer.user()).pubkey !== account) throw new Error('Account changed.');
    return signer;
  }
  const relaySet = () => NostrRelaySet.fromRelayUrls(deps.relays(), client);
  async function epoch(chat: Chat) {
    const entry = resolveCurrentGroupChatEpochEntryValue(chat);
    if (!entry) throw new Error('Accept the current group invitation first.');
    const key = await deps.decrypt(entry.epoch_private_key_encrypted);
    if (!key) throw new Error('Unable to open this group key.');
    const signer = new NostrPrivateKeySigner(key, client);
    if ((await signer.user()).pubkey !== entry.epoch_public_key)
      throw new Error('Group key mismatch.');
    return signer;
  }
  async function write(
    account: string,
    signer: NostrSigner,
    recipient: string,
    label: string,
    value: unknown,
  ) {
    const author = (await signer.user()).pubkey;
    const old = versions.get(account + ':' + author + ':' + label);
    const event = new ClientEvent(client, {
      kind: 30078,
      created_at: Math.max(Math.floor(Date.now() / 1000), (old?.time ?? 0) + 1),
      tags: [['d', label]],
      content: await signer.encrypt(
        client.getUser({ pubkey: recipient }),
        JSON.stringify({ label, recipient, value }),
        'nip44',
      ),
    });
    await event.sign(signer);
    check(account);
    await event.publish(relaySet());
    check(account);
    if (!remember(account, event))
      throw new Error(
        'A newer update arrived while saving. Review the current settings and try again.',
      );
  }
  async function saveDirectory(account: string, room: Directory, creating = false) {
    if (
      creating &&
      (await client.fetchEvent(
        { kinds: [30078], authors: [room.id], '#d': [DIRECTORY], limit: 1 },
        {},
        relaySet(),
      ))
    )
      throw new Error(
        'This group already has a directory. Load its latest invitation before linking it.',
      );
    directory(room, room.id);
    const secret = await deps.current(room.id);
    const signer = new NostrPrivateKeySigner(secret.group_privkey, client);
    const members = secret.recovery_state?.members ?? [];
    if (
      room.owner !== account ||
      !secret.epoch_privkey ||
      (await signer.user()).pubkey !== room.id ||
      members.length !== room.members.length ||
      members.some((k) => !room.members.includes(k))
    )
      throw new Error('Refresh the group membership before saving.');
    const recipient = await new NostrPrivateKeySigner(secret.epoch_privkey, client).user();
    await write(account, signer, recipient.pubkey, DIRECTORY, room);
  }
  async function savePersonal(account: string, p: Personal) {
    await write(account, await identity(account), account, PERSONAL, personal(p));
  }
  function watch(
    account: string,
    chats: Chat[],
    onRoom: (room: Directory) => void,
    onPersonal: (p: Personal) => void,
    onError: (error: Error) => void,
    onUnavailable: (id: string) => void,
  ) {
    const groups = new Map(chats.filter((c) => c.type === 'group').map((c) => [c.publicKey, c]));
    let live = true;
    async function receive(event: ClientEvent, fromCache = false) {
      const label = event.tagValue('d');
      if (!event.verifySignature() || event.kind !== 30078 || !live) return;
      const chat = groups.get(event.pubkey);
      if (label === PERSONAL ? event.pubkey !== account : label !== DIRECTORY || !chat) return;
      const signer = label === PERSONAL ? await identity(account) : await epoch(chat!);
      let payload;
      try {
        payload = JSON.parse(await signer.decrypt(event.author, event.content, 'nip44'));
      } catch (error) {
        if (
          label === DIRECTORY &&
          live &&
          deps.account() === account &&
          remember(account, event, !fromCache)
        )
          onUnavailable(event.pubkey);
        if (label === PERSONAL) throw error;
        return;
      }
      if (
        payload.label !== label ||
        payload.recipient !== (await signer.user()).pubkey ||
        !live ||
        deps.account() !== account
      )
        return;
      if (label === PERSONAL) {
        const p = personal(payload.value);
        if (remember(account, event, !fromCache)) onPersonal(p);
      } else {
        const d = directory(payload.value, event.pubkey);
        if (remember(account, event, !fromCache)) {
          if (d.members.includes(account)) onRoom(d);
          else onUnavailable(d.id);
        }
      }
    }
    const filters = [{ kinds: [30078], authors: [account], '#d': [PERSONAL] }];
    const ids = [...groups.keys()];
    const keys = [account + ':' + PERSONAL, ...ids.map((id) => id + ':' + DIRECTORY)];
    async function restoreCached() {
      for (let i = 0; live && deps.account() === account && i < keys.length; i += 16) {
        const events = await readWorkspaceCache(account, keys.slice(i, i + 16));
        await Promise.allSettled(
          events.map((raw) => raw && receive(new ClientEvent(client, raw), true)),
        );
      }
    }
    void restoreCached().catch(() => {
      /* The relay subscription also works without storage. */
    });
    for (let i = 0; i < ids.length; i += 100)
      filters.push({ kinds: [30078], authors: ids.slice(i, i + 100), '#d': [DIRECTORY] });
    const sub = client.subscribe(
      filters,
      {
        onEvent: (event) =>
          void receive(event).catch(() => {
            if (live)
              onError(
                new Error('A workspace update could not be opened. Check current invitations.'),
              );
          }),
      },
      relaySet(),
    );
    return () => {
      live = false;
      sub.stop();
    };
  }
  // The outer ephemeral event uses the epoch identity. Verify the individual
  // signature inside it before displaying presence or expanding @here.
  async function presence(account: string, chat: Chat, onSignal: (p: Presence) => void) {
    const group = chat.publicKey;
    const key = await epoch(chat);
    const recipient = await key.user();
    check(account);
    let live = true;
    async function receive(event: ClientEvent) {
      if (event.kind !== SIGNAL || event.pubkey !== recipient.pubkey || !event.verifySignature())
        return;
      const { id, pubkey, kind, tags, content, created_at, sig } = JSON.parse(
        await key.decrypt(recipient, event.content, 'nip44'),
      );
      const inner = new ClientEvent(client, { id, pubkey, kind, tags, content, created_at, sig });
      if (
        !live ||
        deps.account() !== account ||
        inner.kind !== SIGNAL ||
        inner.tagValue('h') !== group ||
        !inner.verifySignature() ||
        Math.abs(Date.now() / 1000 - inner.created_at) > 50
      )
        return;
      const { status, typing, text, updatedAt } = JSON.parse(inner.content);
      if (!['online', 'away', 'busy', 'hidden'].includes(status) || typeof typing !== 'boolean')
        return;
      const created = inner.created_at * 1000;
      const time =
        Number.isSafeInteger(updatedAt) && updatedAt >= created && updatedAt < created + 1000
          ? updatedAt
          : created;
      onSignal({
        group,
        author: inner.pubkey,
        status,
        typing,
        time,
        text: status !== 'hidden' && typeof text === 'string' ? text.slice(0, 80) : undefined,
      });
    }
    const sub = client.subscribe(
      { kinds: [SIGNAL], authors: [recipient.pubkey] },
      { onEvent: (event) => void receive(event).catch(() => {}) },
      relaySet(),
    );
    return {
      close() {
        live = false;
        sub.stop();
      },
      async send(status: string, typing: boolean, text?: string) {
        const updatedAt = Date.now();
        const event = new ClientEvent(client, {
          kind: SIGNAL,
          tags: [['h', group]],
          created_at: Math.floor(updatedAt / 1000),
          content: JSON.stringify({
            status,
            typing,
            updatedAt,
            ...(status !== 'hidden' && text ? { text: text.slice(0, 80) } : {}),
          }),
        });
        await event.sign(await identity(account));
        const envelope = new ClientEvent(client, {
          kind: SIGNAL,
          content: await key.encrypt(recipient, JSON.stringify(event.rawEvent()), 'nip44'),
        });
        await envelope.sign(key);
        check(account);
        if (live) await envelope.publish(relaySet());
      },
    };
  }
  async function localScheduleText(
    account: string,
    value: string,
    operation: 'encrypt' | 'decrypt',
  ) {
    const signer = await identity(account);
    const result = await signer[operation](await signer.user(), value, 'nip44');
    check(account);
    return result;
  }
  return { watch, saveDirectory, savePersonal, presence, localScheduleText };
}
