<script lang="ts">
  import type { Chat } from '#src/types/chat.ts';
  import type { Directory } from '#src/stores/nostr/workspace.ts';
  import Icon from '../Icon.svelte';
  export let spaces: Directory[];
  export let invitations: Chat[];
  export let busy: boolean;
  export let status: string;
  export let oncreate: () => void;
  export let onjoin: () => void;
  export let onrestore: () => void;
  export let onsettings: () => void;
  export let onchoose: (id: string) => void;
  export let onaccept: (chat: Chat) => void;
</script>

<div class="welcome" data-testid="workspace-welcome">
  <header>
    <div class="brand"><img src="/pwa/icon-192.png" width="36" height="36" alt="" />Slap</div>
    <button class="settings" onclick={onsettings}><Icon name="settings" />Settings</button>
  </header>
  <main>
    <section aria-labelledby="welcome-heading">
      <div class="mark" aria-hidden="true">
        <img src="/pwa/icon-192.png" width="66" height="66" alt="" />
      </div>
      <h1 id="welcome-heading">Welcome to Slap</h1>
      <p>
        {spaces.length
          ? 'Choose a workspace to pick up where you left off.'
          : 'Create a private workspace for your team, or join one you’ve been invited to.'}
      </p>
      {#each spaces as space (space.id)}
        <button class="space" disabled={busy} onclick={() => onchoose(space.id)}
          ><b>{space.name.slice(0, 2).toUpperCase()}</b>Open {space.name}<Icon
            name="forward"
          /></button
        >
      {/each}
      <div class="actions">
        {#if invitations.length === 1}
          <button
            class="primary"
            data-invitation-id={invitations[0].id}
            disabled={busy}
            onclick={() => onaccept(invitations[0])}>Join {invitations[0].name}</button
          >
        {:else if invitations.length}
          <button class="primary" onclick={onjoin}>Review invitations ({invitations.length})</button
          >
        {/if}
        <button class:primary={!invitations.length} onclick={oncreate}>Create a workspace</button>
        {#if !invitations.length}<button onclick={onjoin}>Join a workspace</button>{/if}
      </div>
      <button class="restore" onclick={onrestore}
        ><Icon name="download" />Restore from backup</button
      >
      {#if status}<p role="status">{status}</p>{/if}
    </section>
  </main>
</div>

<style>
  .welcome {
    --paper: #fffcff;
    --ink: #27192d;
    --muted: #625867;
    --border: #c9becd;
    --primary: #087354;
    --on-primary: white;
    display: flex;
    flex-direction: column;
    height: 100dvh;
    box-sizing: border-box;
    background: linear-gradient(110deg, #391440, #54215b 68%, #37153f);
    color: var(--ink);
    font-family: Arial, Helvetica, sans-serif;
    padding: env(safe-area-inset-top) max(6px, env(safe-area-inset-right))
      max(6px, env(safe-area-inset-bottom)) max(6px, env(safe-area-inset-left));
  }
  :global(body.body--dark) .welcome {
    --paper: #211b24;
    --ink: #faf4fb;
    --muted: #cabfcc;
    --border: #65566b;
    --primary: #71e1ad;
    --on-primary: #133529;
  }
  header,
  .brand,
  button {
    display: flex;
    align-items: center;
  }
  header {
    padding: 10px clamp(12px, 3vw, 44px);
    justify-content: space-between;
    color: white;
  }
  .brand {
    gap: 8px;
    font-size: 24px;
    font-weight: 750;
    letter-spacing: -1px;
  }
  .brand img {
    border-radius: 9px;
  }
  button {
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    color: inherit;
    background: transparent;
    font: inherit;
    border: 0;
    border-radius: 8px;
  }
  button:focus-visible {
    outline: 3px solid #3c96db;
    outline-offset: 3px;
  }
  button:disabled {
    opacity: 0.6;
    cursor: wait;
  }
  .settings {
    min-height: 44px;
    padding: 8px 12px;
    font-size: 14px;
  }
  .settings:hover {
    background: #ffffff19;
  }
  main {
    display: grid;
    flex: 1;
    min-height: 0;
    overflow: auto;
    border-radius: 12px;
    background: var(--paper);
  }
  section {
    width: min(100%, 560px);
    padding: 36px 22px;
    box-sizing: border-box;
    margin: auto;
    text-align: center;
  }
  .mark img {
    border-radius: 17px;
  }
  h1 {
    font-size: clamp(36px, 5vw, 54px);
    line-height: 1.06;
    letter-spacing: -0.05em;
    margin: 20px 0 12px;
  }
  p {
    color: var(--muted);
    line-height: 1.55;
    max-width: 380px;
    margin: 0 auto 28px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .actions button,
  .space {
    min-height: 46px;
    padding: 10px 20px;
    border: 1px solid var(--border);
    font-weight: 650;
    overflow-wrap: anywhere;
  }
  .actions .primary {
    background: var(--primary);
    border-color: var(--primary);
    color: var(--on-primary);
  }
  .actions button:hover,
  .space:hover {
    box-shadow: inset 0 0 0 1px currentColor;
  }
  .restore {
    margin: 12px auto 0;
    min-height: 44px;
    padding: 7px 12px;
    color: var(--muted);
    font-size: 14px;
  }
  .restore:hover {
    text-decoration: underline;
  }
  .space {
    width: 100%;
    margin: 0 0 12px;
    justify-content: start;
    text-align: start;
  }
  .space b {
    padding: 7px;
    color: white;
    background: #54215b;
    border-radius: 6px;
  }
  .space :global(svg) {
    margin-inline-start: auto;
    flex-shrink: 0;
  }
  @media (max-width: 480px) {
    .actions {
      flex-direction: column;
    }
  }
</style>
