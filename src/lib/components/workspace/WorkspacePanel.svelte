<script lang="ts">
  import type { Snippet } from 'svelte';
  import ModalFrame from '../ModalFrame.svelte';
  export let title: string;
  export let busy: boolean;
  export let onclose: () => void;
  export let children: Snippet;
  let width = 0;
</script>

<svelte:window
  bind:innerWidth={width}
  onkeydown={(e) => {
    if (width >= 1100 && title === 'Thread' && e.key === 'Escape' && !busy) onclose();
  }}
/>
{#if width >= 1100 && title === 'Thread'}
  <div class="thread-pane" role="dialog" aria-label={title}>
    <header>
      <h2>{title}</h2>
      <button aria-label="Close dialog" disabled={busy} onclick={onclose}>×</button>
    </header>
    {@render children()}
  </div>
{:else}
  <ModalFrame {title} {busy} {onclose} fullScreenOnPhone={title === 'Thread'}
    >{@render children()}</ModalFrame
  >
{/if}

<style>
  :global(.main-panel):has(.thread-pane) {
    padding-right: min(33vw, 460px);
  }
  .thread-pane {
    position: absolute;
    inset: 0 0 0 auto;
    width: min(33vw, 460px);
    border-left: 1px solid var(--nc-border);
    overflow: auto;
    background: var(--nc-panel-header-bg);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 16px;
    border-bottom: 1px solid var(--nc-border);
  }
  h2 {
    font-size: 1.12rem;
  }
  button {
    background: none;
    color: inherit;
    border: 0;
    font-size: 1.6rem;
    cursor: pointer;
  }
  .thread-pane :global(.ws.form) {
    width: auto;
    max-height: none;
  }
</style>
