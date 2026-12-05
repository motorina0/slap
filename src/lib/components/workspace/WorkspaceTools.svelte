<script lang="ts">
  import Icon from '../Icon.svelte';
  import Avatar from '../Avatar.svelte';
  let channelOnly = false;
  function channelPanel(view: string) {
    channelOnly = true;
    panel.set(view);
  }

  import { onDestroy, tick } from 'svelte';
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
    recentSearches,
    savePreferences,
    saveDraft,
    flushPreferences,
    saveRoom,
    toggle,
    signals,
    workspaceNotice,
  } from '#src/lib/state/workspaces.ts';
  import { bookmarkUrl, canPost, type Directory } from '#src/stores/nostr/workspace.ts';
  import { openExternalHttpUrl } from '#src/utils/externalLinks.ts';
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
    eventIds,
    searchHistory,
    preview,
    asMessage,
    activityLabel,
    activityTime,
    activityIsRead,
    activityReadMarker,
    type SearchConversation,
  } from '#src/services/workspaceHistory.ts';
  import type { Chat, Message } from '#src/types/chat.ts';
  import Archive from './WorkspaceArchive.svelte';
  import Automations from './Automations.svelte';
  import ChannelNotes from './ChannelNotes.svelte';
  import MessageReminder from './MessageReminder.svelte';
  export let showReplies = false;
  export let items: Message[];
  export let room: Directory | undefined;
  export let fileChat = '';
  export let chats: Chat[];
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
    checklist = '',
    assignee = '',
    due = '',
    file: File | undefined;
  let controller = new AbortController();
  let bookmarkTitle = '',
    bookmarkLink = '';
  let previous = '';
  $: following = $preferences.followed ?? [];
  $: followedId = results[0] && eventIds(results[0]).find((id) => following.includes(id));
  $: space = $rooms[$activeSpace];
  $: channels = space ? [space.id, ...space.channels].map((id) => $rooms[id]).filter(Boolean) : [];
  $: directs = chats
    .filter((c) => c.type === 'user' && space?.members.includes(c.publicKey))
    .map((c) => ({ id: c.id, name: authorName(c.publicKey), access: 'dm' as const }));
  $: conversation = room ?? directs.find((c) => c.id === fileChat);
  $: allowReply = !!conversation && (conversation.access === 'dm' || canPost(conversation, me));
  $: conversations = (
    ['Search', 'Files & links', 'Activity', 'Mentions', 'Threads', 'Saved'].includes($panel)
      ? [...channels, ...directs]
      : channels
  ) as SearchConversation[];
  function conversationLabel(id: string) {
    return $rooms[id] ? '#' + (id === space?.id ? 'general' : $rooms[id].name) : authorName(id);
  }
  $: present = Object.values($signals).filter(
    (p) => p.group === room?.id && p.status !== 'hidden' && p.author !== me,
  );
  $: if ($panel !== previous) {
    previous = $panel;
    filter = { ...blankFilter(), view: $panel, channel: channelOnly ? (room?.id ?? '') : '' };
    channelOnly = false;
    error = '';
    results = [];
    bookmarkTitle = bookmarkLink = '';
    file =
      $panel === 'Share encrypted file' && $attachment?.id === fileChat
        ? $attachment?.file
        : undefined;
    if ($attachment) attachment.set(undefined);
    controller.abort();
    if (
      ['Activity', 'Threads', 'Mentions', 'Saved', 'Pins', 'Tasks', 'Files & links'].includes(
        $panel,
      )
    )
      void search();
  }
  let openThread = '';
  let lastThread = '';
  $: currentThread = $panel === 'Thread' ? conversation?.id + ':' + $threadId : '';
  $: if (lastThread !== currentThread) {
    lastThread = currentThread;
    if (currentThread) {
      controller.abort();
      results = [];
    }
  }
  $: threadKey =
    $panel === 'Thread'
      ? $threadId + '|' + conversation?.id + '|' + items.length + '|' + items.at(-1)?.eventId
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
  async function search(remember = false) {
    controller.abort();
    controller = new AbortController();
    const signal = controller.signal;
    error = '';
    try {
      await tick();
      if (signal.aborted) return;
      const rows =
        $panel === 'Thread' && conversation
          ? await readThread(conversation, $threadId)
          : await searchHistory(conversations, filter, $preferences, signal, me);
      if (!signal.aborted) {
        results = rows;
        const query = filter.query.trim();
        if (remember && $panel === 'Search' && query)
          recentSearches.update((list) => [query, ...list.filter((q) => q !== query)].slice(0, 5));
      }
    } catch (e) {
      if (!signal.aborted) error = String(e);
    }
  }
  async function send(target: Directory, text: string) {
    const current = get(rooms)[target.id];
    if (!current || !canPost(current, me) || me !== accountKey() || !text.trim())
      throw new Error('Cannot post to this channel.');
    if (!(await messages.sendMessage(target.id, text))) throw new Error('Message was not sent.');
  }
  async function huddle(target: Directory, mode: 'audio' | 'video') {
    const calls = useCallRoomStore();
    if (calls.busy) throw new Error('An active call is already open.');
    await calls.create(mode);
    if (!calls.shareLink || calls.session?.phase !== 'active')
      throw new Error('Could not start the huddle. Check device permissions.');
    const invitation = calls.shareLink;
    try {
      if (target.id !== room?.id || get(panel) !== 'Huddle')
        throw new Error('The channel changed before the huddle invitation could be sent.');
      await send(target, invitation);
    } catch (error) {
      if (calls.shareLink === invitation) calls.leave();
      throw error;
    }
    panel.set('');
  }
  async function upload(target: string, selected: File) {
    if (!target || target !== fileChat || me !== accountKey())
      throw new Error('Conversation changed.');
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
    const context = currentThread,
      root = row.event_id,
      draft = root && $preferences.threadDrafts?.[root];
    if (
      !root ||
      !draft?.trim() ||
      me !== accountKey() ||
      conversation?.id !== row.chat_public_key ||
      !allowReply
    )
      return;
    const sent = await messages.sendMessage(row.chat_public_key, draft, {
      messageId: message.id,
      eventId: message.eventId,
      text: preview(message.text),
      sender: message.sender,
      authorName: authorName(message.authorPublicKey),
      authorPublicKey: message.authorPublicKey,
      sentAt: message.sentAt,
    });
    if (!sent) throw new Error('Your reply was not sent. Try again.');
    if (me !== accountKey()) return;
    if ($preferences.threadDrafts?.[root] === draft) saveDraft(root, '', 'threadDrafts');
    if (currentThread !== context) return;
    await search();
  }
  async function editBookmarks(remove?: string) {
    const current = room && get(rooms)[room.id];
    if (!current || current.owner !== me || me !== accountKey())
      throw new Error('Only the channel owner can edit bookmarks.');
    const links = current.bookmarks ?? [];
    if (remove) {
      await saveRoom({ ...current, bookmarks: links.filter((b) => b.url !== remove) });
      return;
    }
    const url = bookmarkUrl(bookmarkLink.trim());
    if (links.some((b) => b.url === url)) throw new Error('This link is already bookmarked.');
    if (links.length >= 30) throw new Error('Remove a bookmark before adding another.');
    await saveRoom({ ...current, bookmarks: [...links, { title: bookmarkTitle.trim(), url }] });
    bookmarkTitle = bookmarkLink = '';
  }
  async function setActivityRead(rows: MessageRow[], read: boolean) {
    const team = $activeSpace;
    if (me !== accountKey() || !team || !rows.length) return;
    await chatDataService.setActivityRead(
      rows.map((row) => ({ row, marker: read ? activityReadMarker(row, me) : undefined })),
      () => me === accountKey() && team === get(activeSpace),
    );
  }
  async function changeActivity(rows: MessageRow[], read: boolean) {
    await setActivityRead(rows, read);
    if ($panel === 'Activity') await search();
  }
  async function openResult(row: MessageRow) {
    const view = filter.view;
    if (view === 'Activity') {
      await setActivityRead([row], true);
      if (me !== accountKey() || $panel !== view) return;
    }
    panel.set('');
    await onjump(row);
    if (view === 'Threads' && row.event_id) {
      threadId.set(row.event_id);
      panel.set('Thread');
    }
  }
  async function taskChange(row: MessageRow, line?: number) {
    const latest = await chatDataService.getMessageById(row.id);
    const channel = $rooms[row.chat_public_key];
    if (
      me !== accountKey() ||
      !channel ||
      !canPost(channel, me) ||
      !latest ||
      latest.meta.deleted ||
      latest.author_public_key !== me ||
      latest.chat_public_key !== channel.id ||
      latest.message !== row.message
    ) {
      await search();
      throw new Error('The task changed. Review it before editing.');
    }
    const lines = latest.message.split('\n');
    if (line === undefined)
      lines[0] = lines[0].replace(
        /^Task · (Open|Done) · /,
        (_, status) => 'Task · ' + (status === 'Done' ? 'Open' : 'Done') + ' · ',
      );
    else
      lines[line] = lines[line].replace(/^- \[([ x])\] /, (_, mark) =>
        mark === 'x' ? '- [ ] ' : '- [x] ',
      );
    const text = lines.join('\n');
    const updated = await messages.editMessage(channel.id, String(row.id), text);
    if (!updated || updated.text !== text) throw new Error('Your task changes were not saved.');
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
    <button onclick={() => panel.set('Notes')}><Icon name="compose" />Notes</button>
    <button onclick={() => panel.set('Bookmarks')}><Icon name="bookmark" />Bookmarks</button>
    {#if canPost(room, me)}<button
        title="New task"
        aria-label="＋ Task"
        onclick={() => panel.set('New task')}><Icon name="add" /></button
      >{:else}<span>{room.archived ? 'Archived channel' : 'Announcements only'}</span>{/if}
    <button
      aria-pressed={showReplies}
      title="Toggle replies in the channel timeline"
      onclick={() => (showReplies = !showReplies)}
      ><Icon name="threads" />{showReplies ? 'Hide replies' : 'Show replies'}</button
    >
    {#each present as p}<small
        >{authorName(p.author)} · {p.typing && Date.now() - p.time < 5500
          ? 'typing…'
          : p.text || p.status}</small
      >{/each}
  </div>
{/if}
{#if $panel}
  <ModalFrame title={$panel === 'Saved' ? 'Later' : $panel} {busy} onclose={() => panel.set('')}>
    <div class="ws form">
      {#if error}<p role="alert">{error}</p>{/if}
      {#if $panel === 'Members' && room}
        {#each room.members as key}<div class="line">
            <Avatar name={authorName(key)} publicKey={key} size={32} />{authorName(key)}
            {key === room.owner ? '· Owner' : ''}
          </div>{/each}
      {:else if $panel === 'Notes' && room}{#key room.id}<ChannelNotes {room} />{/key}
      {:else if $panel === 'Bookmarks' && room}
        {#each room.bookmarks ?? [] as entry}
          <div class="line">
            <button onclick={() => run(() => openExternalHttpUrl(entry.url))}>{entry.title}</button>
            {#if room.owner === me}<button
                aria-label={'Remove ' + entry.title}
                onclick={() => run(() => editBookmarks(entry.url))}>Remove</button
              >{/if}
          </div>
        {:else}<p>Keep the links your team uses in this channel.</p>{/each}
        {#if room.owner === me}
          <label>Bookmark title<input bind:value={bookmarkTitle} /></label>
          <label>Web address<input type="url" bind:value={bookmarkLink} /></label>
          <button
            class="primary"
            disabled={!bookmarkTitle.trim() || !bookmarkLink.trim() || busy}
            onclick={() => run(() => editBookmarks())}>Add bookmark</button
          >
        {/if}
      {:else if $panel === 'Archive' && space}<Archive {channels} space={space.id} />
      {:else if $panel === 'Automations'}<Automations {channels} />
      {:else if $panel === 'Huddle' && room}
        <p>
          Start a huddle and share its invitation in #{room.id === space?.id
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
        <label
          >Checklist (one item per line)<textarea bind:value={checklist} maxlength="4000"
          ></textarea></label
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
                  ...checklist
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .map((line) => '- [ ] ' + line),
                ]
                  .filter(Boolean)
                  .join('\n'),
              );
              task = checklist = '';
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
              void search(true);
            }}
          >
            {#if $panel === 'Activity'}
              <label
                >Show activity<select bind:value={filter.activity} onchange={() => void search()}>
                  <option value="">All activity</option>
                  {#each ['Mention', 'Reply', 'Following', 'Reaction', 'Direct message'] as kind}<option
                      >{kind}</option
                    >{/each}
                </select></label
              >
              <label
                ><input
                  type="checkbox"
                  bind:checked={filter.unreadActivity}
                  onchange={() => void search()}
                />Unread only on this device</label
              >
              {#if results.some((row) => !activityIsRead(row, me))}
                <button
                  type="button"
                  disabled={busy}
                  onclick={() => run(() => changeActivity(results, true))}
                  >Mark results as read</button
                >
              {/if}
            {:else if $panel === 'Saved'}
              <label
                >Show saved items<select
                  bind:value={filter.activity}
                  onchange={() => void search()}
                >
                  <option value="">All saved items</option><option value="Due">Reminders due</option
                  ><option value="Upcoming">Upcoming reminders</option>
                </select></label
              >
            {:else if $panel === 'Threads'}
              <label
                >Show threads<select bind:value={filter.activity} onchange={() => void search()}>
                  <option value="">All threads</option><option>Following</option>
                </select></label
              >
            {/if}
            <input
              aria-label="Search messages"
              placeholder="Search downloaded messages"
              bind:value={filter.query}
            />
            {#if $panel === 'Search' && !filter.query && $recentSearches.length}
              <div class="recent-queries">
                <small>Recent searches this session</small>
                {#each $recentSearches as query}<button
                    type="button"
                    onclick={() => {
                      filter.query = query;
                      void search(true);
                    }}>{query}</button
                  >{/each}
              </div>
            {/if}
            <details class="search-filters">
              <summary>Filters</summary>
              <label
                >Conversation<select bind:value={filter.channel}>
                  <option value="">All conversations</option>{#each conversations as c}<option
                      value={c.id}>{conversationLabel(c.id)}</option
                    >{/each}
                </select></label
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
              {#if $panel === 'Search' || $panel === 'Files & links'}<label
                  >File type<select bind:value={filter.fileType}>
                    <option value="">Any type</option><option value="image">Images</option><option
                      value="audio">Audio</option
                    ><option value="video">Video</option><option value="document"
                      >Other files</option
                    >
                  </select></label
                >{/if}
            </details>
            <button class="primary">Search</button>
          </form>
        {/if}
        {#if $panel === 'Thread' && results[0]?.event_id}
          <div class="thread-follow">
            <button
              aria-pressed={!!followedId}
              disabled={busy}
              onclick={() =>
                run(() =>
                  savePreferences({
                    ...$preferences,
                    followed: toggle(following, followedId || results[0].event_id!),
                  }),
                )}
            >
              <Icon name="bell" />{followedId ? 'Unfollow thread' : 'Follow thread'}</button
            >
          </div>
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
            <div class:activity-result={$panel === 'Activity'} class="workspace-result-row">
              <button class="result" onclick={() => run(() => openResult(row))}
                ><small
                  >{conversationLabel(row.chat_public_key)} · {new Date(
                    $panel === 'Activity' ? activityTime(row, me) : row.created_at,
                  ).toLocaleDateString()}{#if $panel === 'Activity' && !activityIsRead(row, me)}
                    · Unread{/if}</small
                >
                <strong
                  >{$panel === 'Activity'
                    ? activityLabel(row, me, !$rooms[row.chat_public_key], following)
                    : authorName(row.author_public_key)}</strong
                >
                <span>{preview(row.message).slice(0, 4000)}</span></button
              >
              {#if $panel === 'Activity'}<button
                  class="activity-read-action"
                  disabled={busy}
                  title={activityIsRead(row, me)
                    ? 'Mark activity as unread'
                    : 'Mark activity as read'}
                  aria-label={activityIsRead(row, me)
                    ? 'Mark activity as unread'
                    : 'Mark activity as read'}
                  onclick={() => run(() => changeActivity([row], !activityIsRead(row, me)))}
                  ><Icon name={activityIsRead(row, me) ? 'unread' : 'check'} /></button
                >{/if}
            </div>
          {/if}{#if $panel === 'Saved'}{#key row.id}<MessageReminder
                {row}
                onchange={() => void search()}
              />{/key}{/if}{#if $panel === 'Tasks' && row.author_public_key === me && canPost($rooms[row.chat_public_key], me)}
            {#each row.message.split('\n') as line, index}
              {#if /^- \[[ x]\] /.test(line)}<label
                  ><input
                    type="checkbox"
                    disabled={busy}
                    checked={line.startsWith('- [x] ')}
                    onchange={() => run(() => taskChange(row, index))}
                  />{line.slice(6)}</label
                >{/if}
            {/each}
            <button onclick={() => run(() => taskChange(row))}
              >{row.message.startsWith('Task · Open') ? 'Mark done' : 'Reopen'}</button
            >
          {/if}
        {:else}<p class="workspace-empty">
            {#if $panel === 'Saved'}Save a message using its bookmark to find it here later.{:else if $panel === 'Activity' && filter.unreadActivity}No
              unread activity matches these filters.{:else if $panel === 'Activity'}Mentions,
              replies to you, reactions to your messages and workspace DMs appear here.{:else if $panel === 'Search' && !filter.query}Search
              messages and files downloaded on this device.{:else}No matching messages loaded.{/if}
          </p>{/each}
        {#if $panel === 'Thread' && results[0]?.event_id && allowReply}
          {@const root = results[0].event_id}
          {@const reply = $preferences.threadDrafts?.[root] ?? ''}
          <div class="reply-box">
            <textarea
              placeholder="Reply in thread"
              value={reply}
              oninput={(e) => saveDraft(root, e.currentTarget.value, 'threadDrafts')}
              onblur={() => void flushPreferences().catch((e) => workspaceNotice.set(String(e)))}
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
                })}>{room ? 'Reply in channel' : 'Reply in conversation'}</button
            >
          </div>
        {/if}
      {/if}
    </div>
  </ModalFrame>
{/if}

<style>
  .workspace-result-row {
    display: grid;
    min-width: 0;
  }
  .activity-result {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px;
  }
  .activity-read-action {
    min-width: 42px;
    min-height: 42px;
    justify-content: center;
  }
</style>
