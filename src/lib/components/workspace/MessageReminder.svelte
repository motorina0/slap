<script lang="ts">
  import { accountKey, preferences, savePreferences } from '#src/lib/state/workspaces.ts';
  import { eventIds } from '#src/services/workspaceHistory.ts';
  import type { MessageRow } from '#src/services/chatDataService.ts';
  export let row: MessageRow;
  export let onchange: () => void;
  const account = accountKey();
  let open = false,
    time = '',
    error = '',
    busy = false;
  $: saved = eventIds(row).find((id) => $preferences.saved.includes(id));
  $: reminder = saved && $preferences.reminders?.[saved];
  function edit() {
    const date = new Date(reminder ? reminder.at : Date.now() + 3600000);
    time = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    error = '';
    open = true;
  }
  async function change(remove = false) {
    if (!saved || busy || accountKey() !== account) return;
    busy = true;
    const reminders = { ...$preferences.reminders };
    try {
      if (remove) delete reminders[saved];
      else reminders[saved] = { chat: row.chat_public_key, at: new Date(time).toISOString() };
      await savePreferences({ ...$preferences, reminders });
      open = false;
      onchange();
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if saved}
  <div class="reminder">
    {#if open}
      <label>Remind me at<input type="datetime-local" bind:value={time} /></label>
      <button disabled={busy || !time} onclick={() => change()}>Set reminder</button>
      <button disabled={busy} onclick={() => (open = false)}>Cancel</button>
    {:else}
      <button onclick={edit}
        >{reminder ? new Date(reminder.at).toLocaleString() : 'Remind me'}</button
      >
      {#if reminder}<button disabled={busy} onclick={() => change(true)}>Clear reminder</button
        >{/if}
    {/if}
    {#if error}<span role="alert">{error}</span>{/if}
  </div>
{/if}

<style>
  .reminder {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }
  .reminder button {
    font-size: 0.84rem;
  }
</style>
