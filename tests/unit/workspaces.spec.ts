import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  directory,
  desiredMembers,
  expandMentions,
  canPost,
  visibleAuthor,
  personal,
  emptyPersonal,
} from '#src/stores/nostr/workspace.ts';
import {
  channelNotificationMode,
  installChannelNotifications,
  resetChannelNotifications,
} from '#src/utils/workspaceNotifications.ts';
import type { MessageRow } from '#src/services/chatDataService.ts';
import {
  activityIsRead,
  activityReadMarker,
  slackRows,
  openBackup,
  sealBackup,
} from '#src/services/workspaceHistory.ts';
import { shareFile, readFile } from '#src/services/workspaceFiles.ts';
import { uploadBlossomBlob, sha256HexFromBlob } from '#src/services/blossomUploadService.ts';
vi.mock('#src/services/blossomUploadService.ts', async (original) => ({
  ...(await original<typeof import('#src/services/blossomUploadService.ts')>()),
  uploadBlossomBlob: vi.fn(),
}));
afterEach(() => vi.unstubAllGlobals());
const a = 'a'.repeat(64),
  b = 'b'.repeat(64),
  c = 'c'.repeat(64);
const room = directory(
  {
    id: c,
    owner: a,
    access: 'internal',
    name: 'Design',
    about: '',
    members: [a, b],
    channels: [],
    writers: [a],
    teams: { design: [b, c] },
    pins: [],
    relays: [],
  },
  c,
);
describe('Workspace boundaries', () => {
  it('retains the timeline of an archived channel and accepts older directories without notes', () => {
    expect(directory(room, c).notes).toBeUndefined();
    const archived = directory({ ...room, archived: true, notes: 'Friday review' }, c);
    expect(canPost(archived, a)).toBe(false);
    expect(visibleAuthor(archived, a)).toBe(true);
    expect(visibleAuthor(archived, b)).toBe(false);
  });
  it('keeps Activity decisions on the account and notices a new reaction in the same second', () => {
    const row: MessageRow = {
      id: 1,
      chat_public_key: c,
      author_public_key: a,
      message: 'Design review',
      created_at: '2026-01-01T10:00:00Z',
      event_id: a,
      meta: { reactions: [{ reactorPublicKey: b, emoji: '👍', eventId: b }] },
    };
    expect(activityIsRead(row, a)).toBe(false);
    row.activity_read = activityReadMarker(row, a);
    expect(activityIsRead(row, a)).toBe(true);
    expect(activityIsRead(row, b)).toBe(false);
    row.meta = { reactions: [{ reactorPublicKey: b, emoji: '👍', eventId: c }] };
    expect(activityIsRead(row, a)).toBe(false);
    row.meta = { reactions: [] };
    expect(activityIsRead(row, a)).toBe(true);
  });
  it('reads legacy preferences and validates new reminder and follow entries', () => {
    expect(personal(emptyPersonal()).reminders).toBeUndefined();
    const reminder = { chat: c, at: '2026-12-10T12:00:00Z' };
    expect(
      personal({ ...emptyPersonal(), followed: [a], saved: [a], reminders: { [a]: reminder } })
        .reminders?.[a],
    ).toEqual(reminder);
    expect(() =>
      personal({ ...emptyPersonal(), reminders: { [a]: { ...reminder, at: 'tomorrow' } } }),
    ).toThrow();
  });
  it('isolates cached alert rules by account and reloads them after a session change', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key),
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    resetChannelNotifications();
    installChannelNotifications(a, { [c]: 'mentions' });
    expect(channelNotificationMode(b, c)).toBe('all');
    expect(channelNotificationMode(a, c)).toBe('mentions');
    values.clear();
    resetChannelNotifications();
    expect(channelNotificationMode(a, c)).toBe('all');
    expect(() => personal({ ...emptyPersonal(), channelAlerts: { [c]: 'sometimes' } })).toThrow();
  });
  it('keeps private channels restricted and shared membership independent', () => {
    expect(desiredMembers(room, [a, b], [a, c])).toEqual([a, c]);
    expect(desiredMembers({ ...room, access: 'private' }, [a, b], [a, c])).toEqual([a]);
    expect(desiredMembers({ ...room, access: 'shared' }, [a, b], [a, c])).toEqual([a, b]);
    expect(canPost(room, b)).toBe(false);
    expect(() => directory({ ...room, members: [b] }, c)).toThrow();
  });
  it('expands team and presence mentions only for channel members', () => {
    expect(expandMentions('@design @here x@y', room, room, [a, c], (key) => key[0])).toBe(
      '@design b @here a x@y',
    );
  });
  it('keeps original Slack authors as labels and authenticates backups', async () => {
    const rows = slackRows([
      { path: 'users.json', data: [{ id: 'U', real_name: 'Anna' }] },
      {
        path: 'export/design/2025.json',
        data: [{ type: 'message', user: 'U', text: 'Review', ts: '1700000000.01' }],
      },
    ]);
    expect(rows[0]).toMatchObject({ author: 'Anna', channel: 'design', text: 'Review' });
    const blob = await sealBackup(rows, 'test password 1');
    expect(await openBackup(blob, 'test password 1')).toEqual(rows);
    await expect(openBackup(blob, 'test password 2')).rejects.toThrow();
  });
  it('uploads ciphertext only and rejects damaged or wrongly keyed downloads', async () => {
    let encrypted!: File;
    vi.mocked(uploadBlossomBlob).mockImplementation(async (blob) => {
      encrypted = blob as File;
      return {
        descriptor: {
          url: 'https://files.example/blob',
          size: blob.size,
          sha256: await sha256HexFromBlob(blob),
        },
      } as Awaited<ReturnType<typeof uploadBlossomBlob>>;
    });
    const file = await shareFile(
      new File(['private content'], 'secret.txt'),
      {} as Parameters<typeof shareFile>[1],
    );
    expect(encrypted.name).toBe('attachment.bin');
    expect(await encrypted.text()).not.toContain('private content');
    vi.stubGlobal('fetch', async () => new Response(encrypted));
    expect(await (await readFile(file)).text()).toBe('private content');
    const { savedFile } = await import('#src/services/workspaceCache.ts');
    const { FILE_PREFIX, restoreSavedFiles } = await import('#src/services/workspaceHistory.ts');
    await readFile(file, undefined, a, () => {});
    expect(await (await savedFile(a, file.hash))?.text()).not.toContain('private content');
    expect(await savedFile(b, file.hash)).toBeUndefined();
    const rows = [
      {
        id: 'original',
        author: a,
        channel: 'team',
        time: new Date().toISOString(),
        text: FILE_PREFIX + JSON.stringify(file),
      },
    ];
    const ciphertext = Buffer.from(await encrypted.arrayBuffer());
    await restoreSavedFiles(
      b,
      rows,
      [{ hash: file.hash, data: ciphertext.toString('base64') }],
      () => {},
    );
    vi.stubGlobal('fetch', async () => {
      throw new Error('test server unavailable');
    });
    expect(await (await readFile(file, undefined, b)).text()).toBe('private content');
    ciphertext[0] ^= 1;
    await expect(
      restoreSavedFiles(
        c,
        rows,
        [{ hash: file.hash, data: ciphertext.toString('base64') }],
        () => {},
      ),
    ).rejects.toThrow();
    expect(await savedFile(c, file.hash)).toBeUndefined();
    vi.stubGlobal('fetch', async () => new Response(encrypted));
    await expect(readFile({ ...file, key: btoa('X'.repeat(32)) })).rejects.toThrow();
    await expect(readFile({ ...file, hash: a })).rejects.toThrow();
    await expect(readFile({ ...file, url: 'http://example.org' })).rejects.toThrow();
  });
});

describe('workspace directory cache', () => {
  it('retains the newest envelope per account and resolves equal timestamps by event ID', async () => {
    const { cacheWorkspaceEvent, readWorkspaceCache } =
      await import('#src/services/workspaceCache.ts');
    const key = c + ':anagram-workspace-v1';
    const base = { pubkey: c, kind: 30078, tags: [], created_at: 4, content: 'encrypted', id: b };
    await Promise.all([
      cacheWorkspaceEvent(a, key, base),
      cacheWorkspaceEvent(a, key, { ...base, created_at: 3 }),
      cacheWorkspaceEvent(a, key, { ...base, id: a }),
    ]);
    expect((await readWorkspaceCache(a, [key]))[0]).toMatchObject({ created_at: 4, id: a });
    expect(await readWorkspaceCache(b, [key])).toEqual([undefined]);
  });
});
