<script lang="ts">
  import Icon from '../Icon.svelte';
  import Avatar from '../Avatar.svelte';
  let channelOnly = false;
  function channelPanel(view: string) {
    channelOnly = true;
    panel.set(view);
  }

  import { onDestroy } from 'svelte';
  import { get } from 'svelte/store';
  import ModalFrame from './WorkspacePanel.svelte';
  import {
    attachment,
    accountKey,
    activeSpace,
    rooms,
    preferences,
    panel,
    threadId,
    savePreferences,
    saveRoom,
    toggle,
    signals,
    workspaceNotice,
  } from '#src/lib/state/workspaces.ts';
  import { canPost, type Directory } from '#src/stores/nostr/workspace.ts';
  import { useNostrStore } from '#src/stores/nostrStore.svelte.ts';
  import { useMessageStore } from '#src/stores/messageStore.svelte.ts';
  import { useCallRoomStore } from '#src/stores/callRoomStore.ts';
  import { chatDataService, type MessageRow } from '#src/services/chatDataService.ts';
  import { shareFile } from '#src/services/workspaceFiles.ts';
  import {
    FILE_PREFIX,
    authorName,
    blankFilter,
    readThread,
    searchHistory,
    preview,
    asMessage,
  } from '#src/services/workspaceHistory.ts';
  import type { Message } from '#src/types/chat.ts';
  import Archive from './WorkspaceArchive.svelte';
  import Automations from './Automations.svelte';
  export let showReplies = false;
  export let items: Message[];
  export let room: Directory | undefined;
  export let fileChat = '';
  export let onjump: (row: MessageRow) => Promise<void>;
  export let onreply: (message: Message) => Promise<void>;
  const me = accountKey(),
    nostr = useNostrStore(),
    messages = useMessageStore();
  let busy = false,
    error = '',
    results: MessageRow[] = [],
    filter = blankFilter(),
    task = '',
    assignee = '',
    due = '',
    reply = '',
    file: File | undefined;
  let controller = new AbortController();
  let previous = '';
  $: space = $rooms[$activeSpace];
  $: channels = space ? [space.id, ...space.channels].map((id) => $rooms[id]).filter(Boolean) : [];
  $: present = Object.values($signals).filter(
    (p) => p.group === room?.id && p.status !== 'hidden' && p.author !== me,
  );
  $: if ($panel !== previous) {
    previous = $panel;
    filter = { ...blankFilter(), view: $panel, channel: channelOnly ? (room?.id ?? '') : '' };
    channelOnly = false;
    error = '';
    results = [];
    reply = '';
    file =
      $panel === 'Share encrypted file' && $attachment?.id === fileChat
        ? $attachment?.file
        : undefined;
    if ($attachment) attachment.set(undefined);
    controller.abort();
    if (
      [
        'Search',
        'Threads',
        'Mentions',
        'Saved',
        'Pins',
        'Tasks',
        'Files & links',
        'Thread',
      ].includes($panel)
    )
      void search();
  }
  let openThread = '';
  $: threadKey =
    $panel === 'Thread'
      ? $threadId + '|' + room?.id + '|' + items.length + '|' + items.at(-1)?.eventId
      : '';
  $: if (openThread !== threadKey) {
    openThread = threadKey;
    if (threadKey) void search();
  }
  onDestroy(() => controller.abort());
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await action();
    } catch (e) {
      error = String(e);
      if (!get(panel)) workspaceNotice.set(error);
    } finally {
      busy = false;
    }
  }
  async function search() {
    controller.abort();
    controller = new AbortController();
    const signal = controller.signal;
    error = '';
    try {
      const rows =
        $panel === 'Thread' && room
          ? await readThread(room, $threadId)
          : await searchHistory(channels, filter, $preferences.saved, signal);
      if (!signal.aborted) results = rows;
    } catch (e) {
      if (!signal.aborted) error = String(e);
    }
  }
  async function send(target: Directory, text: string) {
    if (!canPost(target, me) || me !== accountKey() || !text.trim())
      throw new Error('Cannot post to this channel.');
    if (!(await messages.sendMessage(target.id, text))) throw new Error('Message was not sent.');
  }
  async function huddle(target: Directory, mode: 'audio' | 'video') {
    const calls = useCallRoomStore();
    if (calls.busy) throw new Error('An active call is already open.');
    await calls.create(mode);
    if (!calls.shareLink || calls.session?.phase !== 'active')
      throw new Error('Could not start the huddle. Check device permissions.');
    await send(target, calls.shareLink);
    panel.set('');
  }
  async function upload(target: string, selected: File) {
    if (!target || target !== fileChat || me !== accountKey()) throw new Error('Conversation changed.');
    const shared = await shareFile(selected, {
      serverUrl: nostr.getBlossomServerUrl(),
      signUploadAuthHeader: nostr.signBlossomUploadAuthHeader,
    });
    if (target !== fileChat || me !== accountKey() || get(panel) !== 'Share encrypted file')
      throw new Error('Conversation changed. Choose the file again.');
    if (room && !canPost(room, me)) throw new Error('Cannot post to this channel.');
    if (!(await messages.sendMessage(target, FILE_PREFIX + JSON.stringify(shared))))
      throw new Error('File was not sent.');
    panel.set('');
  }
  async function respond(row: MessageRow) {
    const message = asMessage(row, me);
    if (!reply.trim() || !canPost($rooms[row.chat_public_key], me)) return;
    await messages.sendMessage(row.chat_public_key, reply, {
      messageId: message.id,
      eventId: message.eventId,
      text: preview(message.text),
      sender: message.sender,
      authorName: authorName(message.authorPublicKey),
      authorPublicKey: message.authorPublicKey,
      sentAt: message.sentAt,
    });
    reply = '';
    await search();
  }
  async function openResult(row: MessageRow) {
    const view = filter.view;
    panel.set('');
    await onjump(row);
    if (view === 'Threads' && row.event_id) {
      threadId.set(row.event_id);
      panel.set('Thread');
    }
  }
  async function taskChange(row: MessageRow) {
    const text = row.message.replace(
      /^Task · (Open|Done) · /,
      (_, status) => 'Task · ' + (status === 'Done' ? 'Open' : 'Done') + ' · ',
    );
    await messages.editMessage(row.chat_public_key, String(row.id), text);
    await search();
  }
</script>

{#if room}
  <div class="ws bar">
    <button class="active-tab" onclick={() => panel.set('')}><Icon name="chat" />Messages</button>
    <button onclick={() => channelPanel('Pins')}
      ><Icon name="pin" />Pins{room.pins.length ? ' · ' + room.pins.length : ''}</button
    >
    <button onclick={() => channelPanel('Files & links')}><Icon name="files" />Files & links</button
    >
    <button onclick={() => channelPanel('Tasks')}><Icon name="check" />Tasks</button>
    {#if canPost(room, me)}<button
        title="New task"
        aria-label="＋ Task"
        onclick={() => panel.set('New task')}><Icon name="add" /></button
      >{:else}<span>Announcements only</span>{/if}
    <button
      aria-pressed={showReplies}
      title="Toggle replies in the channel timeline"
      onclick={() => (showReplies = !showReplies)}
      ><Icon name="threads" />{showReplies ? 'Hide replies' : 'Show replies'}</button
    >
    {#each present as p}<small
        >{authorName(p.author)} · {p.typing && Date.now() - p.time < 5500
          ? 'typing…'
          : p.status}</small
      >{/each}
  </div>
{/if}
{#if $panel}
  <ModalFrame title={$panel} {busy} onclose={() => panel.set('')}>
    <div class="ws form">
      {#if error}<p role="alert">{error}</p>{/if}
      {#if $panel === 'Members' && room}
        {#each room.members as key}<div class="line">
            <Avatar name={authorName(key)} publicKey={key} size={32} />{authorName(key)}
            {key === room.owner ? '· Owner' : ''}
          </div>{/each}
      {:else if $panel === 'Archive' && space}<Archive {channels} space={space.id} />
      {:else if $panel === 'Automations'}<Automations {channels} />
      {:else if $panel === 'Huddle' && room}
        <p>
          Start an Iroh call and post its invitation in #{room.id === space?.id
            ? 'general'
            : room.name}. Anyone with the link can request entry. Up to six people can join.
        </p>
        <button onclick={() => run(() => huddle(room!, 'audio'))}>Start audio huddle</button>
        <button onclick={() => run(() => huddle(room!, 'video'))}>Start video huddle</button>
      {:else if $panel === 'Share encrypted file' && fileChat}
        {#if file}<p>{file.name}</p>{/if}<input
          aria-label="File"
          type="file"
          onchange={(e) => (file = e.currentTarget.files?.[0])}
        />
        <button
          class="primary"
          disabled={busy || !file}
          onclick={() => run(() => upload(fileChat, file!))}>Encrypt and send</button
        >
      {:else if $panel === 'New task' && room}
        <label>Task<input bind:value={task} /></label>
        <label
          >Assign to<select bind:value={assignee}
            ><option value="">Unassigned</option>{#each room.members as k}<option value={k}
                >{authorName(k)}</option
              >{/each}</select
          ></label
        >
        <label>Due date<input type="date" bind:value={due} /></label>
        <button
          class="primary"
          disabled={!task.trim()}
          onclick={() =>
            run(async () => {
              await send(
                room!,
                [
                  'Task · Open · ' + task,
                  assignee ? 'nostr:' + nostr.encodeNpub(assignee) : '',
                  due ? 'Due ' + due : '',
                ]
                  .filter(Boolean)
                  .join('\n'),
              );
              task = '';
              due = '';
              assignee = '';
              panel.set('');
            })}>Post task</button
        >
      {:else}
        {#if $panel !== 'Thread'}
          <form
            class="ws form"
            style="width:auto;padding:0;overflow:visible"
            onsubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <input
              aria-label="Search messages"
              placeholder="Search downloaded messages"
              bind:value={filter.query}
            />
            <select aria-label="Channel" bind:value={filter.channel}
              ><option value="">All channels</option>{#each channels as c}<option value={c.id}
                  >{c.id === space?.id ? 'general' : c.name}</option
                >{/each}</select
            >
            <input
              aria-label="Author"
              placeholder="Author name or public key"
              bind:value={filter.author}
            />
            <div class="line">
              <label>From<input type="date" bind:value={filter.from} /></label><label
                >Through<input type="date" bind:value={filter.to} /></label
              >
            </div>
            <button class="primary">Search</button>
          </form>
        {/if}
        {#each results as row, i}
          {#if $panel === 'Thread'}
            {#if i === 1}<div class="reply-divider">
                {results.length - 1}
                {results.length === 2 ? 'reply' : 'replies'}
              </div>{/if}
            <article class="thread-entry">
              <Avatar
                name={authorName(row.author_public_key)}
                publicKey={row.author_public_key}
                size={35}
              />
              <div>
                <strong>{authorName(row.author_public_key)}</strong>
                <small
                  >{new Date(row.created_at).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}</small
                >
                <p>{preview(row.message)}</p>
              </div>
            </article>
          {:else}
            <button class="result" onclick={() => run(() => openResult(row))}
              ><small
                >#{row.chat_public_key === space?.id
                  ? 'general'
                  : $rooms[row.chat_public_key]?.name} ·
                {authorName(row.author_public_key)} · {new Date(
                  row.created_at,
                ).toLocaleString()}</small
              >{preview(row.message).slice(0, 4000)}</button
            >
          {/if}{#if $panel === 'Tasks' && row.author_public_key === me && canPost($rooms[row.chat_public_key], me)}
            <button onclick={() => run(() => taskChange(row))}
              >{row.message.startsWith('Task · Open') ? 'Mark done' : 'Reopen'}</button
            >
          {/if}
        {:else}<p>No matching messages loaded.</p>{/each}
        {#if $panel === 'Thread' && results.length && room && canPost(room, me)}
          <div class="reply-box">
            <textarea
              placeholder="Reply in thread"
              bind:value={reply}
              onkeydown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && reply.trim()) {
                  e.preventDefault();
                  void run(() => respond(results[0]));
                }
              }}></textarea>
            <button
              class="primary"
              disabled={!reply.trim() || busy}
              aria-label="Reply in thread"
              onclick={() => run(() => respond(results[0]))}><Icon name="send" /></button
            >
            <button
              onclick={() =>
                run(async () => {
                  panel.set('');
                  await onreply(asMessage(results[0], me));
                })}>Reply in channel</button
            >
          </div>
        {/if}
      {/if}
    </div>
  </ModalFrame>
{/if}
