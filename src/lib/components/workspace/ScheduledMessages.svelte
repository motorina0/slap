<script lang="ts">
  import { onMount } from 'svelte';
  import { accountKey, activeSpace, rooms } from '#src/lib/state/workspaces.ts';
  import { useChatStore } from '#src/stores/chatStore.svelte.ts';
  import { useMessageStore } from '#src/stores/messageStore.svelte.ts';
  import { useNostrStore } from '#src/stores/nostrStore.svelte.ts';
  import { canPost, isKey } from '#src/stores/nostr/workspace.ts';
  import {
    addScheduled,
    changeScheduled,
    listScheduled,
    type ScheduledMessage,
  } from '#src/services/workspaceSchedule.ts';
  import ModalFrame from '../ModalFrame.svelte';
  import { reportActionFeedback } from '#src/lib/platform/ui.ts';

  export let account: string;
  export let space: string;
  let view: '' | 'Schedule message' | 'Scheduled messages' = '';
  let draft = '',
    chatId = '',
    time = '',
    error = '',
    busy = false;
  let entries: ScheduledMessage[] = [];
  let previews: Record<string, { to: string; text: string }> = {};
  let live = false,
    running = false,
    rerun = false;
  let timer: ReturnType<typeof setTimeout>;
  let channel: BroadcastChannel | undefined;
  let onSaved: () => void = () => {};
  const chatStore = useChatStore(),
    nostr = useNostrStore(),
    messages = useMessageStore();
  const current = () => live && account === accountKey() && space === $activeSpace;
  function audience(chat: string) {
    const team = $rooms[space];
    const target = chatStore.inboxChats.find((c) => c.publicKey === chat);
    if (
      !team?.members.includes(account) ||
      !target ||
      target.meta.inbox_state === 'blocked' ||
      target.meta.deleted_locally
    )
      return;
    if (target.type === 'user') return team.members.includes(chat) ? 'direct' : undefined;
    const room = $rooms[chat];
    if (
      (chat === space || team.channels.includes(chat)) &&
      room &&
      canPost(room, account) &&
      isKey(target.meta.current_epoch_public_key)
    )
      return target.meta.current_epoch_public_key;
  }
  export function compose(chat: string, text: string, saved: () => void) {
    if (!current() || !text.trim() || !audience(chat)) {
      reportActionFeedback({
        message: 'Open an accepted workspace conversation to schedule a message.',
      });
      return;
    }
    const next = new Date(Date.now() + 3600000);
    time = new Date(next.getTime() - next.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    draft = text;
    chatId = chat;
    onSaved = saved;
    error = '';
    view = 'Schedule message';
  }
  export function openList() {
    error = '';
    view = 'Scheduled messages';
    void refresh();
  }
  function changed() {
    channel?.postMessage('changed');
    void refresh();
  }
  async function read(entry: ScheduledMessage) {
    const content = JSON.parse(
      await nostr.workspace.localScheduleText(account, entry.ciphertext, 'decrypt'),
    );
    if (
      !current() ||
      content.id !== entry.id ||
      content.space !== space ||
      content.at !== entry.at ||
      !isKey(content.chat) ||
      typeof content.text !== 'string' ||
      !content.text.trim()
    )
      throw new Error('This scheduled message could not be opened.');
    return content as { chat: string; epoch: string; text: string };
  }
  async function schedule() {
    const at = new Date(time).getTime(),
      epoch = audience(chatId);
    if (!current() || !epoch || !Number.isFinite(at) || at <= Date.now())
      throw new Error('Choose a future time and an available conversation.');
    const id = crypto.randomUUID();
    const ciphertext = await nostr.workspace.localScheduleText(
      account,
      JSON.stringify({ id, space, chat: chatId, epoch, at, text: draft }),
      'encrypt',
    );
    if (!current() || epoch !== audience(chatId))
      throw new Error('The audience changed. Reopen the conversation to schedule.');
    await addScheduled(account, { id, space, at, ciphertext, state: 'queued' });
    if (!current()) return;
    onSaved();
    view = '';
    draft = '';
    changed();
    reportActionFeedback({ message: 'Message scheduled on this device.' });
  }
  async function refresh() {
    if (!current()) return;
    if (running) {
      rerun = true;
      return;
    }
    running = true;
    clearTimeout(timer);
    let waitingForDirectory = false;
    try {
      entries = await listScheduled(account, space);
      if (!current()) return;
      for (const entry of entries) {
        if (entry.state !== 'queued' || entry.at > Date.now() || !navigator.onLine || !current())
          continue;
        let content: Awaited<ReturnType<typeof read>> | undefined;
        try {
          content = await read(entry);
        } catch {
          if (!current()) return;
        }
        if (
          content &&
          $rooms[space]?.channels.includes(content.chat) &&
          !$rooms[content.chat] &&
          chatStore.inboxChats.some((c) => c.id === content!.chat)
        ) {
          waitingForDirectory = true;
          continue;
        }
        if (!current() || !(await changeScheduled(account, entry.id, 'queued', 'claim'))) continue;
        try {
          if (!content) throw new Error('Scheduled message could not be opened.');
          const { chat, epoch, text } = content;
          if (!current() || epoch !== audience(chat))
            throw new Error('The conversation or its membership changed.');
          const recipient = epoch === 'direct' ? chat : epoch;
          const checkAudience = (sender?: string, to?: string) => {
            if (
              !current() ||
              epoch !== audience(chat) ||
              (sender && sender !== account) ||
              (to && to !== recipient)
            )
              throw new Error('The identity or audience changed.');
          };
          if (!(await messages.sendMessage(chat, text, null, { checkAudience })))
            throw new Error('Delivery was not confirmed.');
          await changeScheduled(account, entry.id, 'review', 'remove');
        } catch {
          if (current())
            reportActionFeedback({
              message: 'Check Scheduled messages for a delivery that needs review.',
            });
        }
        channel?.postMessage('changed');
        rerun = true;
      }
      if (view === 'Scheduled messages' && current()) {
        const labels: typeof previews = {};
        for (const entry of entries) {
          if (!current() || view !== 'Scheduled messages') break;
          try {
            const { chat, text } = await read(entry);
            labels[entry.id] = {
              to:
                chat === space
                  ? '#general'
                  : $rooms[chat]
                    ? '#' + $rooms[chat].name
                    : chatStore.inboxChats.find((c) => c.id === chat)?.name || 'Conversation',
              text,
            };
          } catch {
            labels[entry.id] = { to: '', text: 'Message preview unavailable' };
          }
        }
        if (current() && view === 'Scheduled messages') previews = labels;
      }
    } catch (e) {
      if (current()) error = String(e);
    } finally {
      running = false;
      if (current()) {
        const next = entries.find((e) => e.state === 'queued');
        if (rerun) {
          rerun = false;
          timer = setTimeout(refresh, 0);
        } else if (next && navigator.onLine)
          timer = setTimeout(
            refresh,
            Math.max(waitingForDirectory ? 10000 : 250, Math.min(next.at - Date.now(), 2147483647)),
          );
      }
    }
  }
  async function action(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await fn();
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    live = true;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('slap-schedule-' + account);
      channel.onmessage = refresh;
    }
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
      channel?.close();
      channel = undefined;
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };
  });
</script>

{#if view}
  <ModalFrame
    title={view}
    {busy}
    onclose={() => {
      view = '';
      draft = '';
      previews = {};
    }}
  >
    <div class="ws form">
      <p>
        Slap sends while this workspace is open and online on this device. Overdue messages are sent
        when you reopen it.
      </p>
      {#if error}<p role="alert">{error}</p>{/if}
      {#if view === 'Schedule message'}
        <p class="schedule-text">{draft}</p>
        <label>Send at<input type="datetime-local" step="1" bind:value={time} /></label>
        <button class="primary" disabled={busy || !time} onclick={() => action(schedule)}
          >Schedule send</button
        >
      {:else}
        {#each entries as entry (entry.id)}
          <article>
            <strong
              >{previews[entry.id]?.to || 'Conversation'} · {new Date(
                entry.at,
              ).toLocaleString()}</strong
            >
            <p class="schedule-text">{previews[entry.id]?.text ?? 'Opening message…'}</p>
            {#if entry.state === 'review'}<p>
                Check the conversation for delivery before sending another copy.
              </p>{/if}
            <button
              disabled={busy}
              onclick={() =>
                action(async () => {
                  if (current()) await changeScheduled(account, entry.id, entry.state, 'remove');
                  changed();
                })}
              >{entry.state === 'queued'
                ? 'Cancel scheduled message'
                : 'Dismiss from schedule'}</button
            >
          </article>
        {:else}<p>No scheduled messages for this workspace on this device.</p>{/each}
      {/if}
    </div>
  </ModalFrame>
{/if}

<style>
  .schedule-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
