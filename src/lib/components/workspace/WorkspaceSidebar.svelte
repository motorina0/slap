<script lang="ts">
  import WorkspaceWelcome from './WorkspaceWelcome.svelte';
  import Icon from '../Icon.svelte';
  import type { ChannelNotificationMode } from '#src/utils/workspaceNotifications.ts';
  import Avatar from '../Avatar.svelte';
  export let welcome = false;
  export let onwelcome: () => Promise<void>;
  export let dmOnly = false;
  export function invite() {
    show('Members', space);
  }
  export function newChannel() {
    show('New channel');
  }
  function newWorkspace() {
    show('New workspace');
  }
  function joinWorkspace() {
    show('Join a workspace');
  }
  export function switcher() {
    show('Switch workspace');
  }
  export function settingsDialog() {
    show('Settings', space);
  }
  export function more() {
    show('More');
  }
  let folded: string[] = [];
  const icons: Record<string, string> = {
    Threads: 'threads',
    Mentions: 'bell',
    Saved: 'bookmark',
    Tasks: 'check',
    Search: 'search',
    Pins: 'pin',
    Archive: 'download',
    Automations: 'grid',
    'Files & links': 'files',
  };

  import WorkspaceArchive from './WorkspaceArchive.svelte';
  import WorkspaceConnection from './WorkspaceConnection.svelte';
  import type { Chat } from '#src/types/chat.ts';
  import { useChatStore } from '#src/stores/chatStore.svelte.ts';
  import { GROUP_INVITE_REQUEST_TYPE } from '#src/stores/nostr/constants.ts';
  import { useRelayStore } from '#src/stores/relayStore.ts';
  import { useNostrStore } from '#src/stores/nostrStore.svelte.ts';
  import {
    activeSpace,
    accountKey,
    rooms,
    preferences,
    savePreferences,
    saveRoom,
    selectSpace,
    exitSpace,
    panel,
    workspaceNotice,
    resolveKeys,
    changeMembers,
    resumeMembers,
    createRoom,
    register,
    attach,
    toggle,
    flushPreferences,
  } from '#src/lib/state/workspaces.ts';
  import { authorName } from '#src/services/workspaceHistory.ts';
  import type { Directory, Access } from '#src/stores/nostr/workspace.ts';
  import GroupSeedBackup from '../GroupSeedBackup.svelte';
  import ModalFrame from '../ModalFrame.svelte';
  import './workspace.css';
  export let chats: Chat[];
  export let requests: Chat[];
  export let selected = '';
  export let query = '';
  export let onopen: (chat: Chat) => Promise<void>;
  export let onperson: (key: string) => Promise<void>;
  export let onpreferences: () => void;
  export let onpeople: () => void;
  export let onscheduled: () => void;
  export let onnotify: (chat: Chat) => Promise<void>;
  const me = accountKey(),
    relays = useRelayStore(),
    nostr = useNostrStore();
  let dialog = '',
    name = '',
    about = '',
    topic = '',
    members = '',
    writers = '',
    team = '',
    teamMembers = '',
    servers = '',
    category = '',
    existing = '',
    error = '',
    busy = false;
  let access: Access = 'internal';
  let alertMode: ChannelNotificationMode = 'all';
  let statusText = '',
    availability: typeof $preferences.status = 'hidden';
  let target: Directory | undefined;
  let picked: string[] = [];
  let personQuery = '';
  $: spaces = Object.values($rooms).filter((r) => r.access === 'workspace');
  $: space = $rooms[$activeSpace];
  $: chatById = new Map(chats.map((c) => [c.publicKey, c]));
  $: invitations = requests.filter((c) => c.type === 'group' && c.meta.request_type === GROUP_INVITE_REQUEST_TYPE);
  let acceptedId = '';
  let joinStatus = '';
  $: if (welcome && !busy && !dialog && acceptedId && $rooms[acceptedId]?.access === 'workspace' && chatById.has(acceptedId)) {
    const id = acceptedId;
    acceptedId = '';
    void run(() => choose(id));
  }
  async function acceptInvitation(chat: Chat) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const store = useChatStore();
      await store.acceptChat(chat.id);
      await store.reload();
      if (accountKey() !== me) return;
      if (store.requestChats.some((c) => c.id === chat.id)) throw new Error('The invitation is still pending. Try again.');
      joinStatus = 'Invitation accepted. Available workspaces appear here as they sync.';
      acceptedId = chat.id;
      dialog = '';
    } catch (e) {
      error = String(e);
      dialog = 'Join a workspace';
    } finally {
      busy = false;
    }
  }
  $: channelInvitations = requests.filter(
    (c) =>
      c.type === 'group' &&
      c.meta.request_type === GROUP_INVITE_REQUEST_TYPE &&
      space?.channels.includes(c.publicKey),
  );
  $: channels = space ? [space.id, ...space.channels].map((id) => $rooms[id]).filter(Boolean) : [];
  const displayName = (key: string) =>
    chats.find((c) => c.publicKey === key)?.name || authorName(key);
  $: candidates = target
    ? [
        ...new Set(
          target.access === 'private'
            ? (space?.members ?? [])
            : chats.filter((c) => c.type === 'user').map((c) => c.publicKey),
        ),
      ]
        .filter(
          (k) =>
            !target!.members.includes(k) &&
            (displayName(k) + ' ' + k).toLowerCase().includes(personQuery.trim().toLowerCase()),
        )
        .slice(0, 12)
    : [];
  $: sections = [
    ...new Set([
      'Favorites',
      'Channels',
      ...channels.map((c) => $preferences.categories[c.id]).filter(Boolean),
    ]),
  ];
  $: matches = (s: string) => s.toLowerCase().includes(query.toLowerCase());
  $: unread = (id: string) => chatById.get(id)?.unreadCount ?? 0;
  function show(view: string, room?: Directory) {
    target = room;
    dialog = view;
    if (view === 'Set a status') {
      statusText = $preferences.statusText ?? '';
      availability = $preferences.status;
    }
    error = '';
    existing = '';
    team = '';
    teamMembers = '';
    name = room?.name ?? '';
    about = room?.about ?? '';
    topic = room?.topic ?? '';
    access = view === 'New workspace' ? 'workspace' : 'internal';
    members = '';
    picked = [];
    personQuery = '';
    removed = [];
    writers = room?.writers.map(nostr.encodeNpub).join('\n') ?? '';
    servers = room?.relays.join('\n') ?? '';
    alertMode = room ? ($preferences.channelAlerts?.[room.id] ?? 'all') : 'all';
    category = room ? ($preferences.categories[room.id] ?? '') : '';
  }
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await fn();
      dialog = '';
    } catch (e) {
      error = String(e);
      if (!dialog) workspaceNotice.set(error);
    } finally {
      busy = false;
    }
  }
  async function acceptChannels(workspace: string, selected: string[]) {
    const store = useChatStore();
    for (const id of selected) {
      if (
        accountKey() !== me ||
        $activeSpace !== workspace ||
        !$rooms[workspace]?.members.includes(me)
      )
        throw new Error('Reopen the workspace to review its invitations.');
      if (!$rooms[workspace].channels.includes(id)) continue;
      const request = store.requestChats.find(
        (c) =>
          c.publicKey === id &&
          c.type === 'group' &&
          c.meta.request_type === GROUP_INVITE_REQUEST_TYPE,
      );
      if (request) await store.acceptChat(request.id);
    }
    await store.reload();
    if (accountKey() === me && store.requestChats.some((c) => selected.includes(c.publicKey)))
      throw new Error('Some invitations are still pending. Review them and try again.');
  }
  export function stepConversation(direction: number, onlyUnread: boolean) {
    if (!space || dialog) return;
    const order = [
      ...channels.filter((c) => !c.archived).map((c) => c.id),
      ...space.members,
    ].filter((id) => chatById.has(id));
    const at = order.indexOf(selected);
    for (let distance = 1; distance <= order.length; distance++) {
      const id = order[(at + direction * distance + order.length * 2) % order.length];
      if (id === selected || (onlyUnread && !unread(id) && !$preferences.unreadFrom?.[id]))
        continue;
      panel.set('');
      return onopen(chatById.get(id)!);
    }
  }
  async function chooseChannel(room: Directory) {
    const chat = chatById.get(room.id);
    if (chat) await onopen(chat);
    else workspaceNotice.set('Accept the invitation in All chats to open this channel.');
  }
  async function choose(id: string) {
    selectSpace(id);
    if (!id) return onwelcome();
    const chat = useChatStore().inboxChats.find((c) => c.id === id);
    if (chat) await onopen(chat);
  }
  async function created(room: Directory) {
    if (room.access === 'workspace') selectSpace(room.id);
    const chat = useChatStore().inboxChats.find((c) => c.id === room.id);
    if (chat) await onopen(chat);
  }
  function alertRules(ids: string[]) {
    const rules = { ...$preferences.channelAlerts };
    for (const id of ids) {
      if (alertMode === 'all') delete rules[id];
      else rules[id] = alertMode;
    }
    return rules;
  }
  async function settings() {
    if (!target) return;
    await savePreferences({
      ...$preferences,
      categories: { ...$preferences.categories, [target.id]: category.trim() },
      channelAlerts: alertRules([target.id]),
    });
    if (target.owner !== me) return;
    const keys = await resolveKeys(writers);
    const latest = $rooms[target.id];
    if (!latest || latest.owner !== me || me !== accountKey())
      throw new Error('Reopen settings for this channel.');
    if (keys.some((k) => !latest.members.includes(k)))
      throw new Error('Writers must belong to this channel.');
    const urls = servers
      .split(/\s+/)
      .filter(Boolean)
      .map((s) => {
        const u = new URL(s);
        if (!['wss:', 'ws:'].includes(u.protocol) || u.username || u.password)
          throw new Error('Invalid relay URL.');
        return u.href;
      });
    if (
      latest.name !== target.name ||
      latest.about !== target.about ||
      latest.topic !== target.topic ||
      latest.writers.join() !== target.writers.join() ||
      latest.relays.join() !== target.relays.join()
    )
      throw new Error('The channel settings have changed. Reopen settings to review them.');
    await saveRoom({
      ...latest,
      name: name.trim(),
      about,
      topic: topic.trim(),
      writers: keys,
      relays: urls,
    });
  }
  let removed: string[] = [];
  async function membership() {
    if (!target) return;
    const keys = [...new Set([...picked, ...(await resolveKeys(members))])];
    if (target.access === 'private' && keys.some((k) => !space.members.includes(k)))
      throw new Error('Add these people to the workspace first.');
    const latest = $rooms[target.id];
    if (!latest || latest.members.join() !== target.members.join())
      throw new Error('Membership changed. Reopen this window to review the current list.');
    await changeMembers(target, [...target.members.filter((k) => !removed.includes(k)), ...keys]);
  }
  async function saveTeam() {
    const id = team.trim().replace(/^@/, '');
    if (
      !/^[a-zA-Z][\w-]{0,39}$/.test(id) ||
      ['here', 'channel', 'constructor', 'prototype'].includes(id)
    )
      throw new Error('Choose another team handle.');
    const keys = await resolveKeys(teamMembers);
    if (keys.some((k) => !space.members.includes(k))) throw new Error('Choose workspace members.');
    const teams = { ...space.teams };
    if (keys.length) teams[id] = keys;
    else delete teams[id];
    await saveRoom({ ...space, teams });
  }
</script>

{#snippet switchList()}
  {#if spaces.length > 1}
    <nav aria-label="Switch workspace">
      {#each spaces as s}
        <button
          class:current={s.id === $activeSpace}
          title={s.name}
          aria-label={'Open ' + s.name}
          onclick={() => run(() => choose(s.id))}>{s.name.slice(0, 2).toUpperCase()}</button
        >
      {/each}
    </nav>
  {/if}
  {#if spaces.length}<select
      aria-label="Workspace"
      value={$activeSpace}
      onchange={(e) => run(() => choose(e.currentTarget.value))}
    >
      <option value="">Choose workspace</option>
      {#each spaces as s}<option value={s.id}
          >{s.name} ({[s.id, ...s.channels].reduce((n, k) => n + unread(k), 0)})</option
        >{/each}
    </select>{/if}
  <button onclick={() => show('New workspace')}>＋ New workspace</button>
  <button
    onclick={() => {
      dialog = '';
      exitSpace();
    }}>All chats</button
  >
{/snippet}
{#if welcome}
  <WorkspaceWelcome
    {spaces} {invitations} {busy} status={joinStatus || $workspaceNotice}
    oncreate={newWorkspace} onjoin={joinWorkspace} onrestore={() => show('Open backup')}
    onsettings={onpreferences} onchoose={(id) => run(() => choose(id))}
    onaccept={acceptInvitation}
  />
{:else}
<div class="ws rail">
  {#if $workspaceNotice}<p role="status">{$workspaceNotice}</p>
    <button
      onclick={() =>
        run(async () => {
          await flushPreferences();
          workspaceNotice.set('');
        })}>Retry sync</button
    >{/if}
  {#if $preferences.pending}<button onclick={() => run(resumeMembers)}
      >Resume membership update</button
    >{/if}
  {#if space}
    <h2 class="sr-team">{space.name}</h2>
    {#if channelInvitations.length}
      <button
        onclick={() => {
          show('Channel invitations', space);
          picked = channelInvitations.map((c) => c.publicKey);
        }}
      >
        <Icon name="invite" />Review channel invitations ({channelInvitations.length})
      </button>
    {/if}
    {#if !dmOnly}
      <div class="tools">
        {#each ['Threads', 'Mentions', 'Saved', 'Tasks', 'Search'] as view}
          <button onclick={() => panel.set(view)}
            ><Icon name={icons[view]} />{view === 'Saved' ? 'Later' : view}</button
          >
        {/each}
      </div>
      {#each sections as section}
        {@const list = channels.filter(
          (c) =>
            !c.archived &&
            matches(c.id === space.id ? 'general' : c.name) &&
            ($preferences.favorites.includes(c.id)
              ? 'Favorites'
              : $preferences.categories[c.id] || 'Channels') === section,
        )}
        {#if list.length}<button
            class="section-toggle"
            aria-expanded={!folded.includes(section)}
            onclick={() => (folded = toggle(folded, section))}
            ><Icon name={folded.includes(section) ? 'forward' : 'down'} />{section === 'Favorites'
              ? 'Starred'
              : section}</button
          >{/if}
        {#if !folded.includes(section)}
          {#each list as c}
            <div class="line" class:chosen={selected === c.id}>
              <button class="grow" onclick={() => void chooseChannel(c)}
                ><span class="channel-symbol"
                  >{#if c.access === 'private'}<Icon name="lock" />{:else}{c.access === 'shared'
                      ? '↔'
                      : '#'}{/if}</span
                >
                {c.id === space.id ? 'general' : c.name}
                {#if unread(c.id)}<strong>{unread(c.id)}</strong>{/if}
                {#if $preferences.unreadFrom?.[c.id]}<span
                    class="unread-dot"
                    aria-label="Marked as unread"
                  ></span>{/if}
              </button>
              <button aria-label={'Settings for ' + c.name} onclick={() => show('Settings', c)}
                >•••</button
              >
            </div>
          {/each}
        {/if}
      {/each}
      {#if space.owner === me}<button
          class="add-channel"
          aria-label="＋ New channel"
          onclick={() => show('New channel')}><Icon name="add" />Add channel</button
        >{/if}
    {/if}
    <h3>Direct messages</h3>
    {#each space.members.filter((k) => matches(authorName(k))) as key}
      <button class="person-row" class:chosen={selected === key} onclick={() => onperson(key)}
        ><Avatar name={authorName(key)} publicKey={key} size={22} />{authorName(key)}
        {key === me ? '(you)' : ''}
        {unread(key) || ''}{#if $preferences.unreadFrom?.[key]}<span
            class="unread-dot"
            aria-label="Marked as unread"
          ></span>{/if}</button
      >
    {/each}
    {#if space.owner === me}<button onclick={() => show('Members', space)}
        ><Icon name="invite" />Invite people</button
      >{/if}
    <button onclick={more}><Icon name="more" />More</button>
    <details>
      <summary>Manage workspace</summary>
      <div class="management">
        <button onclick={() => show('Settings', space)}>Workspace settings</button>
        {#if space.owner === me}
          <button onclick={() => show('Members', space)}>Manage members</button>
          <button onclick={() => show('User groups')}>User groups</button>
        {/if}
      </div>
    </details>
    <details>
      <summary>Availability & notifications</summary>
      <button onclick={() => show('Set a status')}
        >{$preferences.statusText || 'Set a status'}</button
      >
      <h3>Availability in the open channel</h3>
      <select
        aria-label="Availability"
        value={$preferences.status}
        onchange={(e) =>
          run(() =>
            savePreferences({
              ...$preferences,
              status: e.currentTarget.value as typeof $preferences.status,
            }),
          )}
      >
        <option value="hidden">Hidden</option><option value="online">Online</option><option
          value="away">Away</option
        ><option value="busy">Busy</option>
      </select>
      <label
        ><input
          type="checkbox"
          checked={$preferences.quiet}
          onchange={() =>
            run(() => savePreferences({ ...$preferences, quiet: !$preferences.quiet }))}
        /> Pause message notifications</label
      >
    </details>
  {/if}
</div>
{/if}
{#if dialog}
  <ModalFrame title={dialog} {busy} onclose={() => (dialog = '')}>
    <div class="ws form">
      {#if error}<p role="alert">{error}</p>{/if}
      {#if dialog === 'Switch workspace'}{@render switchList()}
      {:else if dialog === 'Channel invitations' && target}
        <p>Choose the channels you want to join in {target.name}.</p>
        {#each channelInvitations as c (c.id)}
          <label class="invite-choice"
            ><input type="checkbox" bind:group={picked} value={c.publicKey} />{c.name}</label
          >
        {/each}
        <button
          class="primary"
          disabled={busy || !picked.length}
          onclick={() => run(() => acceptChannels(target!.id, [...picked]))}
          >Join selected channels</button
        >
      {:else if dialog === 'Join a workspace'}
        {#if invitations.length}
          <h3>Group invitations</h3>
          {#each invitations as chat (chat.id)}
            <button data-invitation-id={chat.id} disabled={busy} onclick={() => acceptInvitation(chat)}>Join {chat.name}</button>
          {/each}
        {/if}
        <p>Share your invitation address with a teammate. When they invite you, the invitation will appear here.</p>
        <label
          >Your invitation address<input
            readonly
            value={nostr.encodeNpub(me)}
            onfocus={(e) => e.currentTarget.select()}
          /></label
        >
        <button
          class="primary"
          onclick={() => run(() => navigator.clipboard.writeText(nostr.encodeNpub(me)))}
          >Copy my address</button
        >
      {:else if dialog === 'Set a status'}
        <label
          >Status message<input
            maxlength="80"
            bind:value={statusText}
            placeholder="e.g. Reviewing proposals"
          /></label
        >
        <label
          >Share availability<select bind:value={availability}
            ><option value="hidden">Hidden</option><option value="online">Online</option><option
              value="away">Away</option
            ><option value="busy">Busy</option></select
          ></label
        >
        <p>
          Online, Away and Busy share your status with members in the open channel. Hidden keeps it
          private.
        </p>
        <button
          class="primary"
          onclick={() =>
            run(() =>
              savePreferences({
                ...$preferences,
                status: availability,
                statusText: statusText.trim() || undefined,
              }),
            )}>Save status</button
        >
      {:else if dialog === 'Connection status'}
        <WorkspaceConnection />
      {:else if dialog === 'Keyboard shortcuts'}
        <dl>
          <dt>Search workspace</dt>
          <dd>Ctrl K or ⌘ K</dd>
          <dt>Previous or next conversation</dt>
          <dd>Alt ↑ / Alt ↓</dd>
          <dt>Previous or next unread conversation</dt>
          <dd>Alt Shift ↑ / Alt Shift ↓</dd>
          <dt>Close a dialog or thread</dt>
          <dd>Esc</dd>
        </dl>
      {:else if dialog === 'More'}
        <button onclick={() => show('Set a status')}>Set a status</button>
        <button onclick={() => show('Connection status')}>Connection status</button>
        <button onclick={() => show('Keyboard shortcuts')}>Keyboard shortcuts</button>
        <button
          onclick={() => {
            dialog = '';
            onscheduled();
          }}><Icon name="send" />Scheduled messages</button
        >
        <button onclick={() => show('Browse channels')}
          ><Icon name="search" />Browse channels</button
        >
        {#each ['Files & links', 'Pins', 'Archive', 'Automations'] as view}<button
            onclick={() => {
              dialog = '';
              panel.set(view);
            }}><Icon name={icons[view]} />{view}</button
          >{/each}
        <button onclick={switcher}>Switch or create workspace</button>
        <button
          onclick={() => {
            dialog = '';
            onpeople();
          }}><Icon name="group" />People</button
        >
        <button
          onclick={() => {
            dialog = '';
            onpreferences();
          }}><Icon name="settings" />Preferences</button
        >
        <button
          onclick={() => {
            dialog = '';
            exitSpace();
          }}>All chats</button
        >
      {:else if dialog === 'Archive channel' && target}
        <p>
          Archive #{target.name}? Members can still find and read its history in Browse channels.
          Slap closes the composer until you restore the channel. Other clients can still publish.
        </p>
        <button
          class="primary"
          onclick={() => run(() => saveRoom({ ...$rooms[target!.id], archived: true }))}
          >Confirm archive</button
        >
      {:else if dialog === 'Browse channels' && space}
        <label>Find a channel<input bind:value={name} placeholder="Channel name" /></label>
        {#each channels.filter((c) => (c.id === space.id ? 'general' : c.name)
            .toLowerCase()
            .includes(name.toLowerCase())) as c}
          <button onclick={() => run(() => chooseChannel(c))}
            >#{c.id === space.id ? 'general' : c.name}{c.archived ? ' · Archived' : ''}</button
          >
          {#if c.archived && c.owner === me}<button
              onclick={() => run(() => saveRoom({ ...c, archived: false }))}
              >Restore #{c.name}</button
            >{/if}
        {:else}<p>No matching channels.</p>{/each}
      {:else if dialog === 'Open backup'}<WorkspaceArchive
          channels={[]}
          space=""
        />{:else if dialog === 'New workspace' || dialog === 'New channel'}
        {#if dialog === 'New channel'}
          <label
            >Access<select bind:value={access}
              ><option value="internal">Everyone in this workspace</option><option value="private"
                >Selected members</option
              ><option value="shared">Shared across workspaces</option></select
            ></label
          >
        {/if}
        {#if dialog === 'New workspace'}<p>
            What’s your team called? Slap will create a private <strong>#general</strong> channel for
            everyone.
          </p>{/if}
        <label
          >Name<input
            placeholder={dialog === 'New workspace' ? 'e.g. North Studio' : 'e.g. product-design'}
            bind:value={name}
            maxlength="80"
          /></label
        >
        <label
          >Description<textarea
            placeholder="What will people use this for? (optional)"
            bind:value={about}></textarea></label
        >
        <small
          >Next, save a recovery phrase so you can restore access if you lose this device.</small
        >
        <button class="primary" disabled={!name.trim()} onclick={() => (dialog = 'Recovery backup')}
          >Continue</button
        >
        <details>
          <summary>Use an existing Nostr group</summary><label
            >Group<select bind:value={existing}
              ><option value="">Select group</option>
              {#each chats.filter((c) => c.type === 'group' && (!$rooms[c.publicKey] || (dialog === 'New channel' && $rooms[c.publicKey]?.access !== 'workspace' && !space.channels.includes(c.publicKey)))) as c}
                <option value={c.publicKey}
                  >{$rooms[c.publicKey]?.name || c.name} · {c.publicKey.slice(0, 8)}</option
                >
              {/each}
            </select></label
          >
          <button
            disabled={!existing || busy}
            onclick={() =>
              run(async () => {
                if ($rooms[existing]) await attach(space, $rooms[existing]);
                else
                  await created(
                    await register(
                      existing,
                      name.trim() || chatById.get(existing)!.name,
                      about,
                      access,
                      access === 'workspace' ? undefined : space,
                    ),
                  );
              })}>Use group</button
          >
        </details>
      {:else if dialog === 'Recovery backup'}
        <GroupSeedBackup
          relayUrls={access === 'workspace' ? relays.relays : space.relays}
          {busy}
          onverified={(phrase) =>
            run(async () =>
              created(
                await createRoom(
                  phrase,
                  name,
                  about,
                  access,
                  access === 'workspace' ? undefined : space,
                ),
              ),
            )}
        />
      {:else if dialog === 'Members' && target}
        <h3>Invite people to {target.name}</h3>
        {#if candidates.length || personQuery || picked.length}
          <label>Find people<input bind:value={personQuery} placeholder="Search by name" /></label>
          {#each candidates as key}<label class="invite-choice">
              <input
                type="checkbox"
                checked={picked.includes(key)}
                onchange={() => (picked = toggle(picked, key))}
              />
              <Avatar publicKey={key} name={displayName(key)} size={24} />{displayName(key)}
            </label>{/each}
          {#if picked.length}<small>{picked.length} selected</small>{/if}
        {/if}
        <label
          >Members<textarea
            rows="2"
            placeholder="Paste a teammate’s invitation address"
            bind:value={members}></textarea></label
        >
        <small
          >Teammates can find their address under Join a workspace. Separate addresses with commas
          or new lines.</small
        >
        <button
          class="primary"
          disabled={busy || (!members.trim() && !removed.length && !picked.length)}
          onclick={() => run(membership)}
          >{busy
            ? 'Updating…'
            : removed.length
              ? 'Apply membership changes'
              : 'Send invitations'}</button
        >
        {#if removed.length}<p role="status">
            Removing {removed.length}
            {removed.length === 1 ? 'person' : 'people'} changes the encryption keys for affected channels.
            Shared channels keep their own membership.
          </p>{/if}
        <h3>{target.members.length} {target.members.length === 1 ? 'member' : 'members'}</h3>
        {#each target.members as key}
          <div class="line member-line">
            <Avatar publicKey={key} name={authorName(key)} size={34} />
            <div class="grow">
              <strong>{authorName(key)} {key === me ? '(you)' : ''}</strong><small
                title={nostr.encodeNpub(key)}
                >{nostr.encodeNpub(key).slice(0, 18)}…{nostr.encodeNpub(key).slice(-6)}</small
              >
            </div>
            {#if key === target.owner}<small>Owner</small>{:else}<button
                disabled={busy}
                onclick={() => (removed = toggle(removed, key))}
                >{removed.includes(key) ? 'Undo removal' : 'Remove'}</button
              >{/if}
          </div>
        {/each}
      {:else if dialog === 'User groups'}
        {#each Object.entries(space.teams) as [handle, keys]}<button
            onclick={() => {
              team = handle;
              teamMembers = keys.map(nostr.encodeNpub).join('\n');
            }}>@{handle}</button
          >{/each}
        <label>Handle<input bind:value={team} placeholder="developers" /></label>
        <label
          >Members, one npub per line. Clear to remove the group.<textarea bind:value={teamMembers}
          ></textarea></label
        >
        <button class="primary" onclick={() => run(saveTeam)}>Save user group</button>
      {:else if target}
        {@const id = target.id}
        <label>Category<input bind:value={category} /></label>
        <button
          onclick={() =>
            run(() =>
              savePreferences({ ...$preferences, favorites: toggle($preferences.favorites, id) }),
            )}
          >{$preferences.favorites.includes(id) ? 'Remove favorite' : 'Add to favorites'}</button
        >
        <label
          >Channel alerts<select bind:value={alertMode}>
            <option value="all">All messages</option><option value="mentions"
              >Only mentions of me</option
            ><option value="muted">Mute messages</option>
          </select></label
        >
        {#if target.access === 'workspace'}<button
            onclick={() =>
              run(() =>
                savePreferences({
                  ...$preferences,
                  channelAlerts: alertRules([id, ...$rooms[id].channels]),
                }),
              )}>Apply alerts to all current workspace channels</button
          >{/if}
        {#if chatById.get(id)?.meta.notifications_enabled === false}<button
            onclick={() => run(() => onnotify(chatById.get(id)!))}
            >Enable channel alerts on this device</button
          >{/if}
        {#if target.owner === me}
          {#if target.access !== 'internal'}<button onclick={() => show('Members', target)}
              >Manage members</button
            >{/if}
          <label>Name<input bind:value={name} /></label>
          <label
            >Topic<input
              bind:value={topic}
              maxlength="250"
              placeholder="Shown in the channel header"
            /></label
          >
          <label>Description<textarea bind:value={about}></textarea></label>
          <details>
            <summary>Advanced channel settings</summary><label
              >Announcement authors (npubs). Leave empty for all members. The owner can always post.<textarea
                bind:value={writers}></textarea></label
            >
            <label>Recommended relays<textarea bind:value={servers}></textarea></label>
          </details>
          {#if target.access !== 'workspace' && !target.archived}<button
              onclick={() => show('Archive channel', target)}>Archive channel</button
            >{/if}
        {:else}<p>{target.about}</p>
          <p>{target.relays.join(' ')}</p>{/if}
        <button
          onclick={() =>
            run(async () => {
              for (const url of target!.relays) relays.addRelay(url);
              await nostr.ensureRelayConnections(relays.relays);
            })}>Add recommended relays to this device</button
        >
        <button class="primary" disabled={busy} onclick={() => run(settings)}>Save settings</button>
      {/if}
    </div>
  </ModalFrame>
{/if}
