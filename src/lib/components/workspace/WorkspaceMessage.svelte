<script lang="ts">
  import Icon from '../Icon.svelte';
  export let replyCount = 0;
  import type { Message } from '#src/types/chat.ts';
  import type { Directory } from '#src/stores/nostr/workspace.ts';
  import {
    accountKey,
    preferences,
    panel,
    threadId,
    savePreferences,
    saveRoom,
    toggle,
    workspaceNotice,
  } from '#src/lib/state/workspaces.ts';
  import { fileInfo, download } from '#src/services/workspaceHistory.ts';
  import { readFile } from '#src/services/workspaceFiles.ts';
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
  {#if file}<button
      disabled={busy}
      onclick={() =>
        run(async () => {
          const f = file!;
          download(await readFile(f), f.name);
        })}>Download encrypted file · {file.name} ({Math.ceil(file.bytes / 1024)} KiB)</button
    >{/if}
  {#if room && id && !message.meta.group_epoch_notice}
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
      <button
        disabled={busy}
        onclick={() =>
          run(() =>
            savePreferences({ ...$preferences, saved: toggle($preferences.saved, saved || id) }),
          )}
        aria-label={saved ? 'Unsave' : 'Save'}
        title={saved ? 'Remove from Later' : 'Save for later'}
        class:marked={!!saved}><Icon name="bookmark" /></button
      >
      {#if room.owner === accountKey()}<button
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
