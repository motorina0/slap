<script lang="ts">
  import { onDestroy } from 'svelte';
  import { mediaTypeForName, readFile, type SharedFile } from '#src/services/workspaceFiles.ts';
  import { download } from '#src/services/workspaceHistory.ts';
  import Icon from '../Icon.svelte';
  import { savedFile, saveFiles } from '#src/services/workspaceCache.ts';
  import { accountKey } from '#src/lib/state/workspaces.ts';
  const account = accountKey();
  let offline: boolean | undefined;
  function check() {
    controller.signal.throwIfAborted();
    if (!account || account !== accountKey()) throw new Error('Account changed.');
  }
  async function offlineStatus() {
    error = '';
    try {
      offline = !!(await savedFile(account, file.hash));
    } catch (e) {
      error = String(e);
    }
  }
  async function toggleOffline() {
    if (pending) return;
    pending = true;
    error = '';
    try {
      check();
      if (offline) await saveFiles(account, new Map([[file.hash, undefined]]), check);
      else await readFile(file, controller.signal, account, check);
      check();
      offline = !offline;
    } catch (e) {
      if (!controller.signal.aborted) error = String(e);
    } finally {
      pending = false;
    }
  }
  export let file: SharedFile;
  let url = '',
    error = '',
    pending = false;
  const controller = new AbortController();
  $: type = mediaTypeForName(file.name);
  function closePreview() {
    if (url) URL.revokeObjectURL(url);
    url = '';
  }
  onDestroy(() => {
    controller.abort();
    closePreview();
  });
  async function open(preview: boolean) {
    if (pending) return;
    if (preview && url) {
      closePreview();
      return;
    }
    pending = true;
    error = '';
    try {
      const bytes = await readFile(file, controller.signal, account);
      check();
      if (preview && type) url = URL.createObjectURL(bytes.slice(0, bytes.size, type));
      else download(bytes, file.name);
    } catch (e) {
      if (!controller.signal.aborted)
        error = e instanceof Error ? e.message : 'Unable to open file.';
    } finally {
      pending = false;
    }
  }
</script>

<div class="encrypted-file">
  <div class="file-line">
    <Icon name="files" />
    <div>
      <strong>{file.name}</strong><small>Encrypted file · {Math.ceil(file.bytes / 1024)} KiB</small>
    </div>
    {#if type}<button disabled={pending} aria-expanded={!!url} onclick={() => open(true)}
        >{url ? 'Hide preview' : 'Preview'}</button
      >{/if}
    <button
      aria-label={'Download encrypted file · ' + file.name}
      title="Download"
      disabled={pending}
      onclick={() => open(false)}><Icon name="download" /></button
    >
  </div>
  <details
    ontoggle={(e) => {
      if (e.currentTarget.open) void offlineStatus();
    }}
  >
    <summary>Offline access</summary>
    {#if offline !== undefined}<button disabled={pending} onclick={toggleOffline}>
        {offline ? 'Remove offline copy' : 'Keep file offline'}
      </button>{/if}
  </details>
  {#if url && type.startsWith('image/')}<img src={url} alt={file.name} />
  {:else if url && type.startsWith('audio/')}<audio controls src={url}></audio>
  {:else if url && type.startsWith('video/')}
    <!-- svelte-ignore a11y_media_has_caption -->
    <video controls playsinline src={url}></video>
  {/if}
  {#if error}<small role="alert">{error}</small>{/if}
</div>

<style>
  .encrypted-file {
    width: fit-content;
    max-width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--nc-border);
    border-radius: 8px;
    overflow-wrap: anywhere;
  }
  .file-line {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  small {
    display: block;
    color: var(--nc-text-secondary);
  }
  button {
    color: inherit;
    background: transparent;
    padding: 5px;
    border: 0;
    cursor: pointer;
  }
  details {
    margin-top: 4px;
    font-size: 0.82rem;
  }
  summary {
    cursor: pointer;
    color: var(--nc-text-secondary);
  }
  .file-line :global(svg) {
    width: 18px;
    height: 18px;
  }
  img,
  video,
  audio {
    display: block;
    max-width: 100%;
    max-height: 260px;
    margin-top: 8px;
  }
</style>
