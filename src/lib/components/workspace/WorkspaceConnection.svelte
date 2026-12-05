<script lang="ts">
  import { toStore } from 'svelte/store';
  import { useNostrStore } from '#src/stores/nostrStore.svelte.ts';
  import { useRelayStore } from '#src/stores/relayStore.ts';

  const nostr = useNostrStore();
  const relays = useRelayStore();
  const state = toStore(() => ({
    urls: relays.relays,
    version: nostr.relayStatusVersion,
    syncing: nostr.isReconnectHealing,
    progress: nostr.reconnectHealingStatusLabel,
  }));
  function connectionList(urls: string[], _version: number) {
    return urls.map((url) => ({ url, status: nostr.getRelayConnectionState(url) }));
  }
  $: servers = connectionList($state.urls, $state.version);
  $: connected = servers.filter((server) => server.status === 'connected').length;
  let refreshing = false,
    error = '';
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    error = '';
    try {
      await nostr.runReconnectHealing('manual-refresh');
    } catch (e) {
      error = String(e);
    } finally {
      refreshing = false;
    }
  }
</script>

<p role="status">
  {connected
    ? 'Connected to ' +
      connected +
      ' of ' +
      servers.length +
      (servers.length === 1 ? ' server' : ' servers')
    : 'No servers connected'}
</p>
{#if !connected}<p>You can read downloaded conversations while Slap reconnects.</p>{/if}
{#if $state.syncing && $state.progress}<p aria-live="polite">{$state.progress}</p>{/if}
<button class="primary" disabled={refreshing || $state.syncing} onclick={refresh}
  >{refreshing || $state.syncing ? 'Checking for messages…' : 'Check for new messages'}</button
>
{#if error}<p role="alert">{error}</p>{/if}
<details>
  <summary>Server details</summary>
  {#each servers as server (server.url)}
    <p class="server"><span>{server.url}</span> · {server.status}</p>
  {:else}
    <p>No app servers configured.</p>
  {/each}
</details>

<style>
  .server {
    overflow-wrap: anywhere;
  }
</style>
