<script lang="ts">
  import { accountKey, rooms, saveRoom } from '#src/lib/state/workspaces.ts';
  import type { Directory } from '#src/stores/nostr/workspace.ts';
  export let room: Directory;
  let editing = false,
    original = '',
    draft = '',
    busy = false,
    error = '';
  function edit() {
    original = room.notes ?? '';
    draft = original;
    error = '';
    editing = true;
  }
  async function save() {
    if (busy) return;
    const latest = $rooms[room.id];
    if (!latest || latest.owner !== accountKey() || latest.archived) return;
    if ((latest.notes ?? '') !== original) {
      error = 'Someone changed these notes. Copy your edits before reopening the current version.';
      return;
    }
    busy = true;
    error = '';
    try {
      await saveRoom({ ...latest, notes: draft.trim() });
      editing = false;
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if editing}
  <label>Channel notes<textarea rows="10" maxlength="4000" bind:value={draft}></textarea></label>
  <div class="line">
    <button class="primary" disabled={busy} onclick={save}>Save notes</button>
    <button
      disabled={busy}
      onclick={() => {
        editing = false;
        error = '';
      }}>Cancel</button
    >
  </div>
{:else}
  {#if room.notes}<p class="notes">{room.notes}</p>{:else}<p>
      Keep decisions and reference information for this channel here.
    </p>{/if}
  {#if room.owner === accountKey() && !room.archived}<button onclick={edit}
      >{room.notes ? 'Edit notes' : 'Add notes'}</button
    >{/if}
{/if}
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .notes {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.55;
  }
</style>
