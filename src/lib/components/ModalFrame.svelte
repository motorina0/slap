<script lang="ts">
  import type { Snippet } from 'svelte';
  import { portal } from '#src/lib/actions/portal.ts';
  import { dismissOnBackdrop } from '#src/lib/actions/dismissOnBackdrop.ts';
  import Icon from './Icon.svelte';
  export let title: string;
  export let label: string | undefined = undefined;
  export let closeLabel = 'Close dialog';
  export let busy = false;
  export let persistent = false;
  export let fullScreenOnPhone = false;
  export let onclose: () => void;
  export let children: Snippet;
  function show(node: HTMLDialogElement) {
    node.showModal();
    return { destroy: () => node.close() };
  }
</script>

<dialog
  class="modal"
  class:phone-screen={fullScreenOnPhone}
  aria-label={label ?? title}
  use:portal
  use:show
  use:dismissOnBackdrop={() => {
    if (!busy && !persistent) onclose();
  }}
  oncancel={(event) => {
    if (busy || persistent) event.preventDefault();
  }}
  onclose={(event) => {
    if (event.currentTarget.isConnected) onclose();
  }}
>
  <header>
    <h2>{title}</h2>
    <button class="icon-button" aria-label={closeLabel} disabled={busy} onclick={onclose}
      ><Icon name="close" /></button
    >
  </header>
  {@render children()}
</dialog>

<style>
  dialog {
    margin: auto;
    max-width: calc(100vw - 24px);
    color: var(--nc-text);
  }
  dialog::backdrop {
    background: #0008;
  }
  @media (max-width: 767px) {
    dialog.phone-screen[open] {
      display: flex;
      flex-direction: column;
      width: 100vw;
      height: 100dvh;
      max-width: 100vw;
      max-height: 100dvh;
      box-sizing: border-box;
      margin: 0;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
        env(safe-area-inset-left);
      border: 0;
      border-radius: 0;
    }
    .phone-screen :global(.ws.form) {
      flex: 1;
      min-height: 0;
      max-height: none;
    }
    .phone-screen > header {
      margin: 0;
      padding: 12px 16px;
    }
  }
</style>
