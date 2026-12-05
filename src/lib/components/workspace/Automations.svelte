<script lang="ts">
  import type { Directory } from '#src/stores/nostr/workspace.ts';
  import { download } from '#src/services/workspaceHistory.ts';
  import { accountKey } from '#src/lib/state/workspaces.ts';
  export let channels: Directory[];
  let group = channels[0]?.id ?? '',
    command = '/help',
    action = 'reply',
    value = '',
    source = 'generic',
    name = 'updates',
    rules: {
      group: string;
      command: string;
      action: string;
      value: string;
      source: string;
      name: string;
    }[] = [];
  function add() {
    rules = [
      ...rules,
      {
        group,
        action,
        command: action === 'incoming' ? '' : command,
        value: ['reply', 'outgoing'].includes(action) ? value : '',
        source: action === 'incoming' ? source : '',
        name: action === 'incoming' ? name : '',
      },
    ];
    value = '';
  }
</script>

<p>
  Invite the workspace bot to the channel. Build rules here, then load the downloaded rules.json in
  the bot.
</p>
<label
  >Channel<select bind:value={group}
    >{#each channels as c}<option value={c.id}>{c.name}</option>{/each}</select
  ></label
>
<label
  >Action<select bind:value={action}
    ><option value="reply">Reply to a command</option><option value="outgoing"
      >Send command text to a webhook</option
    ><option value="incoming">Post incoming webhook</option><option value="summary"
      >Summarize recent messages with Ollama</option
    ></select
  ></label
>
{#if action === 'incoming'}
  <label
    >Provider<select bind:value={source}
      >{#each ['generic', 'github', 'gitlab', 'jira'] as provider}<option value={provider}
          >{provider}</option
        >{/each}</select
    ></label
  >
  <label>Webhook path name<input bind:value={name} /></label>
{:else}
  <label>Command<input bind:value={command} /></label>
  {#if action === 'reply'}<label>Reply<textarea bind:value></textarea></label
    >{:else if action === 'outgoing'}<label
      >Destination environment variable (HOOK_…)<input bind:value /></label
    >{/if}
{/if}
<button
  disabled={!group ||
    (action === 'incoming' ? !/^[\w-]+$/.test(name) : !/^\/[\w-]+$/.test(command)) ||
    (action === 'reply' && !value.trim()) ||
    (action === 'outgoing' && !/^HOOK_[A-Z0-9_]+$/.test(value))}
  onclick={add}>Add rule</button
>
{#each rules as rule, i}<div class="line">
    <span class="grow">{rule.action} · {rule.action === 'incoming' ? rule.name : rule.command}</span
    ><button onclick={() => (rules = rules.filter((_, j) => i !== j))}>Remove</button>
  </div>{/each}
<button
  class="primary"
  disabled={!rules.length}
  onclick={() =>
    download(
      new Blob([JSON.stringify({ allowed: [accountKey()], rules }, null, 2)], {
        type: 'application/json',
      }),
      'rules.json',
    )}>Download rules</button
>
