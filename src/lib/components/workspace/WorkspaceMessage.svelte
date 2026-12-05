<script lang="ts">
  import Icon from '../Icon.svelte';
  import { shareOrigin } from '#src/utils/shareOrigin.ts';
  const linkOrigin = shareOrigin();
  export let replyCount = 0;
  export let teamConversation = false;
  import type { Message } from '#src/types/chat.ts';
  import type { Directory } from '#src/stores/nostr/workspace.ts';
  import {
    accountKey,
    preferences,
    panel,
    threadId,
    savePreferences,
    saveRoom,
    setUnreadMarker,
    toggle,
    workspaceNotice,
  } from '#src/lib/state/workspaces.ts';
  import { fileInfo } from '#src/services/workspaceHistory.ts';
  import EncryptedFile from './EncryptedFile.svelte';
  import { reportActionFeedback } from '#src/lib/platform/ui.ts';
  export let message: Message;
  export let room: Directory | undefined;
  $: file = fileInfo(message.text);
  $: id = message.eventId ?? '';
  $: ids =
    typeof message.meta.edited === 'object' ? [id, ...message.meta.edited.previousEventIds] : [id];
  $: saved = $preferences.saved.find((k) => ids.includes(k));
  $: pinned = room?.pins.find((k) => ids.includes(k));
  let busy = false,
    expanded = false;
  async function changeSaved() {
    const current = $preferences;
    if (!saved) return savePreferences({ ...current, saved: [...current.saved, id] });
    const reminders = { ...current.reminders };
    for (const key of ids) delete reminders[key];
    await savePreferences({
      ...current,
      saved: current.saved.filter((key) => !ids.includes(key)),
      reminders,
    });
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      workspaceNotice.set(String(e));
    } finally {
      busy = false;
    }
  }
</script>

{#if !message.meta.deleted}
  {#if file}{#key message.text}<EncryptedFile {file} />{/key}{/if}
  {#if teamConversation && id && !message.meta.group_epoch_notice}
    {#if replyCount}<button
        class="reply-count"
        onclick={() => {
          threadId.set(id);
          panel.set('Thread');
        }}><Icon name="threads" />{replyCount} {replyCount === 1 ? 'reply' : 'replies'}</button
      >{/if}
    <button
      class="mobile-actions"
      aria-label="Message shortcuts"
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}><Icon name="more" /></button
    >
    <div class="actions message-tools" class:expanded>
      <button
        onclick={() => {
          threadId.set(id);
          panel.set('Thread');
        }}
        aria-label="Thread"
        title="Reply in thread"><Icon name="threads" /></button
      >
      {#if linkOrigin}<button
          disabled={busy}
          aria-label="Copy message link"
          title="Copy message link"
          onclick={() =>
            run(async () => {
              await navigator.clipboard.writeText(linkOrigin + '/chats#message=' + id);
              reportActionFeedback({ message: 'Message link copied.' });
            })}><Icon name="link" /></button
        >{/if}
      <button
        disabled={busy}
        onclick={() => run(changeSaved)}
        aria-label={saved ? 'Unsave' : 'Save'}
        title={saved ? 'Remove from Later' : 'Save for later'}
        class:marked={!!saved}><Icon name="bookmark" /></button
      >
      <button
        disabled={busy}
        aria-label="Mark as unread"
        title="Mark as unread"
        onclick={() => run(() => setUnreadMarker(message.chatId, id))}
        ><Icon name="unread" /></button
      >
      {#if room && room.owner === accountKey()}<button
          disabled={busy}
          onclick={() => run(() => saveRoom({ ...room!, pins: toggle(room!.pins, pinned || id) }))}
          aria-label={pinned ? 'Unpin' : 'Pin to channel'}
          title={pinned ? 'Unpin' : 'Pin to channel'}
          class:marked={!!pinned}><Icon name="pin" /></button
        >{/if}
    </div>
  {/if}
{/if}

<style>
  .actions {
    display: flex;
    gap: 10px;
    margin-top: 4px;
  }
  button {
    color: inherit;
    background: none;
    border: 0;
    text-align: left;
    padding: 4px 0;
    font-size: 0.8rem;
    cursor: pointer;
    opacity: 0.8;
  }
  button:hover {
    text-decoration: underline;
    opacity: 1;
  }
</style>
