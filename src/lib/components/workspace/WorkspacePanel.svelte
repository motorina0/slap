<script lang="ts">
  import type { Snippet } from 'svelte';
  import ModalFrame from '../ModalFrame.svelte';
  export let title: string;
  export let busy: boolean;
  export let onclose: () => void;
  export let children: Snippet;
  let width = 0;
  $: pageView = ['Activity', 'Later', 'Threads', 'Mentions'].includes(title);
  $: inline = (width >= 768 && pageView) || (width >= 1100 && title === 'Thread');
</script>

<svelte:window
  bind:innerWidth={width}
  onkeydown={(e) => {
    if (inline && e.key === 'Escape' && !busy) onclose();
  }}
/>
{#if inline}
  <div
    class:thread-pane={!pageView}
    class:workspace-page={pageView}
    role="dialog"
    aria-label={title}
  >
    <header>
      <h2>{title}</h2>
      <button aria-label="Close dialog" disabled={busy} onclick={onclose}>×</button>
    </header>
    {@render children()}
  </div>
{:else}
  <ModalFrame {title} {busy} {onclose} fullScreenOnPhone={title === 'Thread' || pageView}
    >{@render children()}</ModalFrame
  >
{/if}

<style>
  :global(.main-panel:has(> .workspace-page) > :not(.workspace-page)) {
    display: none;
  }
  .workspace-page {
    min-height: 0;
    overflow: auto;
    flex: 1;
    background: var(--paper);
  }
  .workspace-page header {
    padding: 18px 24px;
  }
  .workspace-page h2 {
    font-size: 1.4rem;
  }
  .workspace-page > :global(.ws.form) {
    max-height: none;
    max-width: 880px;
    padding: 20px 24px;
  }
  .workspace-page :global(form) {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: end;
  }
  .workspace-page :global(form > input) {
    flex: 1 1 200px;
  }
  .workspace-page :global(.result) {
    padding: 14px;
    border-radius: 9px;
    gap: 7px;
  }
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
