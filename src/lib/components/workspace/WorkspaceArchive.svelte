<script lang="ts">
  import { onDestroy } from 'svelte';
  import { readFile } from '#src/services/workspaceFiles.ts';
  import {
    fileInfo,
    exportSavedFiles,
    restoreSavedFiles,
    archive,
    download,
    openBackup,
    sealBackup,
    slackRows,
    preview,
    type ArchiveRow,
  } from '#src/services/workspaceHistory.ts';
  import { chatDataService } from '#src/services/chatDataService.ts';
  import {
    groupPhraseFromEntropy,
    makeGroupRecoveryBackup,
    parseGroupRecoveryBackup,
  } from '#src/stores/nostr/groupRecovery.ts';
  import { isKey, type Directory } from '#src/stores/nostr/workspace.ts';
  import { useNostrStore } from '#src/stores/nostrStore.svelte.ts';
  import { accountKey } from '#src/lib/state/workspaces.ts';
  export let channels: Directory[];
  export let space: string;
  let restoredSpace = '';
  const me = accountKey(),
    nostr = useNostrStore();
  let mounted = true;
  onDestroy(() => {
    mounted = false;
  });
  function guard() {
    const workspace = space;
    return () => {
      if (!mounted || !me || me !== accountKey() || workspace !== space)
        throw new Error('The active workspace changed. Reopen the archive to continue.');
    };
  }
  let password = '',
    query = '',
    notice = '',
    busy = false,
    includeKeys = false,
    includeFiles = false;
  let results: ArchiveRow[] = [],
    recovery: ReturnType<typeof makeGroupRecoveryBackup>[] = [];
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    notice = '';
    try {
      await fn();
    } catch (e) {
      notice = String(e);
    } finally {
      busy = false;
    }
  }
  async function search() {
    const check = guard();
    const rows = await archive(me, space || restoredSpace, undefined, query);
    check();
    results = rows;
  }
  async function save() {
    const check = guard(),
      withRecovery = includeKeys,
      withFiles = includeFiles,
      passphrase = password;
    const rows = await archive(me, space, undefined, '', Infinity),
      keys = [];
    check();
    for (const room of channels) {
      for await (const batch of chatDataService.messageBatches(room.id)) {
        check();
        for (const row of batch)
          if (!row.meta.deleted)
            rows.push({
              id: room.id + ':' + (row.event_id ?? row.id),
              channel: room.name,
              author: row.author_public_key,
              time: row.created_at,
              text: row.message,
            });
      }
      if (withRecovery && room.owner === me) {
        const secret = await nostr.groupRecovery.current(room.id);
        check();
        keys.push(
          makeGroupRecoveryBackup(
            groupPhraseFromEntropy(secret.recovery_entropy!),
            secret.recovery_state!.relays,
          ),
        );
      }
    }
    check();
    const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
    const files = withFiles ? await exportSavedFiles(me, unique, check) : undefined;
    check();
    const backup = await sealBackup(
      {
        version: 1,
        space,
        channels,
        rows: unique,
        files,
        keys,
      },
      passphrase,
    );
    check();
    download(backup, 'workspace.anagram');
    password = '';
    notice = files
      ? 'Encrypted archive created with ' +
        files.length +
        (files.length === 1 ? ' offline file.' : ' offline files.')
      : 'Encrypted archive created.';
  }
  async function restore(file: File) {
    const check = guard();
    const data = await openBackup(file, password);
    check();
    if (
      data.version !== 1 ||
      !isKey(data.space) ||
      (space && data.space !== space) ||
      !Array.isArray(data.rows) ||
      !Array.isArray(data.keys) ||
      !data.rows.every(
        (r: ArchiveRow) =>
          r && [r.id, r.channel, r.time, r.author, r.text].every((v) => typeof v === 'string'),
      )
    )
      throw new Error('Choose a backup of this workspace.');
    const restoredKeys = data.keys.map((key: unknown) =>
      parseGroupRecoveryBackup(JSON.stringify(key)),
    );
    await restoreSavedFiles(me, data.rows, data.files, check);
    check();
    await archive(me, data.space, data.rows);
    check();
    password = '';
    restoredSpace = data.space;
    recovery = restoredKeys;
    notice = 'Messages restored to the local archive.';
    await search();
  }
  async function importSlack(files: FileList) {
    const check = guard();
    const inputs = [];
    for (const f of Array.from(files))
      if (f.name.endsWith('.json'))
        inputs.push({ path: f.webkitRelativePath || f.name, data: JSON.parse(await f.text()) });
    const rows = slackRows(inputs);
    check();
    await archive(me, space, rows);
    check();
    notice = rows.length + ' Slack messages imported on this device.';
    await search();
  }
</script>

{#if space}<h3>Encrypted export</h3>
  <p>
    Includes downloaded channel messages and file references. Restore opens them in the local
    archive. To include attachment bytes, keep those files offline first.
  </p>{:else}<p>
    Open a backup to browse its history and extract any included group recovery keys. Use Restore
    group to recover each group.
  </p>{/if}
<label
  >Backup password (12+ characters)<input
    type="password"
    autocomplete="new-password"
    bind:value={password}
  /></label
>
{#if space}<label
    ><input type="checkbox" bind:checked={includeFiles} />Include files kept offline (up to 64 MiB)</label
  ><label
    ><input type="checkbox" bind:checked={includeKeys} /> Include recovery keys for groups I own</label
  >
  <button disabled={busy} onclick={() => run(save)}>Download encrypted backup</button>{/if}
<label
  >Open encrypted backup<input
    type="file"
    disabled={busy}
    onchange={(e) => {
      const f = e.currentTarget.files?.[0];
      if (f) void run(() => restore(f));
    }}
  /></label
>
{#each recovery as key}<button
    onclick={() =>
      download(new Blob([JSON.stringify(key)]), 'PRIVATE-' + key.group_pubkey + '.json')}
    >Download unencrypted recovery key for Restore group · {key.group_pubkey.slice(0, 12)}</button
  >{/each}
{#if space}<h3>Slack import</h3>
  <label
    >Select an extracted Slack export folder<input
      type="file"
      multiple
      webkitdirectory
      disabled={busy}
      onchange={(e) => {
        const files = e.currentTarget.files;
        if (files) void run(() => importSlack(files));
      }}
    /></label
  >
  <label
    >Or select JSON files<input
      type="file"
      multiple
      accept=".json"
      disabled={busy}
      onchange={(e) => {
        const files = e.currentTarget.files;
        if (files) void run(() => importSlack(files));
      }}
    /></label
  >
{/if}{#if notice}<p role="status">{notice}</p>{/if}
{#if space || restoredSpace}<h3>Local archive</h3>
  <input placeholder="Search imported history" bind:value={query} />
  <button onclick={() => run(search)}>Show up to 200 matches</button>
  {#each results as row}<article>
      <small>{row.channel} · {row.author} · {row.time}</small>
      <p>{preview(row.text)}</p>
      {#if fileInfo(row.text)}<button
          disabled={busy}
          onclick={() =>
            run(async () => {
              const file = fileInfo(row.text)!;
              const check = guard();
              const bytes = await readFile(file, undefined, me);
              check();
              download(bytes, file.name);
            })}>Download attachment</button
        >{/if}
    </article>{/each}
{/if}
