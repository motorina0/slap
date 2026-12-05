import { savedFile, saveFiles } from './workspaceCache.ts';
import { BLOSSOM_MEDIA_MAX_BYTES } from './blossomUploadService.ts';
import { mediaTypeForName, decryptFile } from './workspaceFiles.ts';
import { activityReactionIds, chatDataService, type MessageRow } from './chatDataService.ts';
import { visibleAuthor, type Directory, type Personal } from '#src/stores/nostr/workspace.ts';
import type { Message, MessageMetadata } from '#src/types/chat.ts';
import { rememberAccountDatabase } from '#src/utils/indexedDbStorage.ts';
import { getPublicProfile } from '#src/lib/state/publicProfiles.ts';

export interface Filter {
  view: string;
  query: string;
  author: string;
  from: string;
  to: string;
  channel: string;
  fileType: string;
  activity: string;
  unreadActivity: boolean;
}
export const blankFilter = (): Filter => ({
  view: 'Search',
  query: '',
  author: '',
  from: '',
  to: '',
  channel: '',
  fileType: '',
  activity: '',
  unreadActivity: false,
});
export const authorName = (key: string) => getPublicProfile(key)?.name || key.slice(0, 12);
export function eventIds(row: MessageRow) {
  const edit = (row.meta as MessageMetadata).edited;
  return [
    ...(row.event_id ? [row.event_id] : []),
    ...(typeof edit === 'object' ? edit.previousEventIds : []),
  ];
}
export function asMessage(row: MessageRow, account: string): Message {
  return {
    id: String(row.id),
    chatId: row.chat_public_key,
    text: row.message,
    sentAt: row.created_at,
    eventId: row.event_id,
    authorPublicKey: row.author_public_key,
    sender: row.author_public_key === account ? 'me' : 'them',
    meta: row.meta,
    nostrEvent: null,
  };
}
export const FILE_PREFIX = 'Anagram encrypted file v1\n';
export function fileInfo(text: string) {
  if (!text.startsWith(FILE_PREFIX)) return null;
  try {
    const file = JSON.parse(text.slice(FILE_PREFIX.length));
    if (
      ['name', 'url', 'key', 'iv', 'hash'].every((k) => typeof file[k] === 'string') &&
      Number.isSafeInteger(file.bytes)
    )
      return file as import('./workspaceFiles.ts').SharedFile;
  } catch {
    /* Ordinary text with an invalid attachment header. */
  }
  return null;
}
export const preview = (text: string) => fileInfo(text)?.name ?? text;

export type SearchConversation = Directory | { id: string; name: string; access: 'dm' };
export function attachmentTypes(row: MessageRow) {
  const encrypted = fileInfo(row.message);
  if (encrypted) return [mediaTypeForName(encrypted.name).split('/')[0] || 'document'];
  return ((row.meta as MessageMetadata).attachments ?? []).map((a) => {
    const type = a.mimeType?.split('/')[0];
    return ['image', 'audio', 'video'].includes(type) ? type : 'document';
  });
}
export function activityKinds(row: MessageRow, me: string, dm: boolean, followed: string[] = []) {
  const meta = row.meta as MessageMetadata;
  const incoming = row.author_public_key !== me;
  return [
    ...(incoming && meta.mentions_me ? ['Mention'] : []),
    ...(incoming && meta.reply?.authorPublicKey === me ? ['Reply'] : []),
    ...(incoming && meta.reply?.eventId && followed.includes(meta.reply.eventId)
      ? ['Following']
      : []),
    ...(incoming && dm ? ['Direct message'] : []),
    ...(!incoming && meta.reactions?.some((r) => r.reactorPublicKey !== me) ? ['Reaction'] : []),
  ];
}
export function activityReadMarker(row: MessageRow, me: string) {
  const reactions = row.author_public_key === me ? activityReactionIds(row.meta, me) : [];
  return { account: me, reactions };
}
export function activityIsRead(row: MessageRow, me: string) {
  const marker = row.activity_read;
  if (marker?.account !== me) return false;
  const seen = new Set(marker.reactions);
  return activityReadMarker(row, me).reactions.every((id) => seen.has(id));
}
export function activityTime(row: MessageRow, me: string) {
  let latest = row.created_at;
  if (row.author_public_key === me)
    for (const reaction of (row.meta as MessageMetadata).reactions ?? [])
      if (reaction.reactorPublicKey !== me && reaction.createdAt && reaction.createdAt > latest)
        latest = reaction.createdAt;
  return latest;
}
export function activityLabel(row: MessageRow, me: string, dm: boolean, followed: string[]) {
  if (row.author_public_key !== me)
    return [authorName(row.author_public_key), ...activityKinds(row, me, dm, followed)].join(' · ');
  const reactors = (row.meta as MessageMetadata).reactions ?? [];
  return (
    [
      ...new Set(
        reactors
          .filter((r) => r.reactorPublicKey !== me)
          .map((r) => authorName(r.reactorPublicKey)),
      ),
    ].join(', ') + ' reacted'
  );
}
export async function searchHistory(
  channels: SearchConversation[],
  f: Filter,
  personal: Pick<Personal, 'saved' | 'followed' | 'reminders'>,
  signal: AbortSignal,
  me: string,
) {
  const { saved, followed = [], reminders = {} } = personal;
  const now = Date.now();
  const result: MessageRow[] = [];
  const time = (row: MessageRow) =>
    f.view === 'Activity' ? activityTime(row, me) : row.created_at;
  const newestFirst = (a: MessageRow, b: MessageRow) => time(b).localeCompare(time(a));
  for (const room of channels) {
    if (f.channel && room.id !== f.channel) continue;
    let batch = await chatDataService.listLatestMessages(room.id, 200);
    let count = 0;
    while (batch.rows.length) {
      signal.throwIfAborted();
      for (const row of [...batch.rows].reverse()) {
        const meta = row.meta as MessageMetadata;
        if (meta.deleted || (room.access !== 'dm' && !visibleAuthor(room, row.author_public_key)))
          continue;
        if (f.fileType && !attachmentTypes(row).includes(f.fileType)) continue;
        if (f.view === 'Activity') {
          const activity = activityKinds(row, me, room.access === 'dm', followed);
          if (!activity.length || (f.activity && !activity.includes(f.activity))) continue;
          if (f.unreadActivity && activityIsRead(row, me)) continue;
        }
        if (
          f.view === 'Files & links' &&
          !fileInfo(row.message) &&
          !meta.attachments?.length &&
          !/https?:\/\//i.test(row.message)
        )
          continue;
        if (f.view === 'Mentions' && !meta.mentions_me) continue;
        if (f.view === 'Threads') {
          const watching = eventIds(row).some((id) => followed.includes(id));
          if (f.activity === 'Following' ? !watching : !watching && !meta.reply) continue;
        }
        if (f.view === 'Saved') {
          const key = eventIds(row).find((id) => saved.includes(id));
          if (!key) continue;
          const at = reminders[key] && Date.parse(reminders[key].at);
          if (f.activity === 'Due' && (at === undefined || at > now)) continue;
          if (f.activity === 'Upcoming' && (at === undefined || at <= now)) continue;
        }
        if (
          f.view === 'Pins' &&
          (room.access === 'dm' || !eventIds(row).some((key) => room.pins.includes(key)))
        )
          continue;
        if (f.view === 'Tasks' && !row.message.startsWith('Task · ')) continue;
        if (f.query && !preview(row.message).toLowerCase().includes(f.query.toLowerCase()))
          continue;
        if (
          f.author &&
          !(authorName(row.author_public_key) + ' ' + row.author_public_key)
            .toLowerCase()
            .includes(f.author.toLowerCase())
        )
          continue;
        if (f.from && Date.parse(time(row)) < Date.parse(f.from + 'T00:00:00')) continue;
        if (f.to && Date.parse(time(row)) > Date.parse(f.to + 'T23:59:59.999')) continue;
        result.push(row);
        if (f.view !== 'Activity' && ++count === 100) break;
      }
      if (result.length > 100) {
        result.sort(newestFirst);
        result.length = 100;
      }
      if (!batch.has_more || count === 100) break;
      batch = await chatDataService.listMessagesBefore(room.id, batch.rows[0], 200);
    }
  }
  return result.sort(newestFirst).slice(0, 100);
}
export async function readThread(room: SearchConversation, id: string) {
  const allowed = (row: MessageRow | null): row is MessageRow =>
    !!row &&
    row.chat_public_key === room.id &&
    !row.meta.deleted &&
    (room.access === 'dm' || visibleAuthor(room, row.author_public_key));
  let root = await chatDataService.getMessageByEventIdOrEditReference(id);
  if (!allowed(root)) throw new Error('Load this message first.');
  const ancestors = new Set<number>();
  while (root && !ancestors.has(root.id)) {
    ancestors.add(root.id);
    const parent = (root.meta as MessageMetadata).reply?.eventId;
    if (!parent) break;
    const next = await chatDataService.getMessageByEventIdOrEditReference(parent);
    if (!allowed(next)) break;
    root = next;
  }
  const rows: MessageRow[] = [root];
  const seen = new Set([root.id]);
  for (let i = 0; i < rows.length && i < 250; i++) {
    for (const child of await chatDataService.listMessagesReplyingTo(room.id, eventIds(rows[i]))) {
      if (allowed(child) && !seen.has(child.id)) {
        seen.add(child.id);
        rows.push(child);
      }
    }
  }
  return [rows[0], ...rows.slice(1).sort((a, b) => a.created_at.localeCompare(b.created_at))];
}

export interface ArchiveRow {
  id: string;
  channel: string;
  author: string;
  time: string;
  text: string;
}
export function slackRows(files: { path: string; data: unknown }[]) {
  const names = new Map<string, string>();
  for (const f of files)
    if (f.path.split('/').pop() === 'users.json' && Array.isArray(f.data))
      for (const u of f.data) if (u?.id) names.set(u.id, String(u.real_name || u.name || u.id));
  const rows: ArchiveRow[] = [];
  for (const { path, data } of files) {
    if (!Array.isArray(data)) continue;
    for (const m of data) {
      if (m?.type !== 'message' || typeof m.text !== 'string' || !Number.isFinite(Number(m.ts)))
        continue;
      const channel = path.split('/').at(-2) ?? 'Slack';
      rows.push({
        id: 'slack:' + channel + ':' + m.ts,
        channel,
        author: String(names.get(m.user) || m.username || m.user || 'Slack'),
        time: new Date(Number(m.ts) * 1000).toISOString(),
        text: m.text,
      });
    }
  }
  return rows;
}
// Imported authors are historical labels. Keep them out of signed chat history.
export async function archive(
  account: string,
  space: string,
  rows?: ArchiveRow[],
  query = '',
  limit = 200,
) {
  const name = 'anagram-archive-' + account;
  rememberAccountDatabase(name);
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('messages', { keyPath: ['space', 'id'] });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<ArchiveRow[]>((resolve, reject) => {
      const tx = db.transaction('messages', rows ? 'readwrite' : 'readonly');
      const store = tx.objectStore('messages');
      const found: ArchiveRow[] = [];
      tx.oncomplete = () => resolve(found);
      tx.onabort = () => reject(tx.error);
      if (rows) {
        for (const row of rows) store.put({ ...row, space });
      } else {
        const cursor = store.openCursor(IDBKeyRange.bound([space], [space, []]));
        cursor.onsuccess = () => {
          const item = cursor.result;
          if (!item) return;
          const row = item.value as ArchiveRow;
          if (
            [row.text, row.channel, row.author]
              .join(' ')
              .toLowerCase()
              .includes(query.toLowerCase())
          )
            found.push(row);
          if (found.length < limit) item.continue();
        };
      }
    });
  } finally {
    db.close();
  }
}
const MAX_BACKUP_FILE_BYTES = 64 * 1024 * 1024;
type BackupFile = { hash: string; data: string };
function referencedFiles(rows: ArchiveRow[]) {
  const files = new Map<string, NonNullable<ReturnType<typeof fileInfo>>>();
  for (const row of rows) {
    const file = fileInfo(row.text);
    if (file) files.set(file.hash, file);
  }
  return files;
}
function encodeBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export async function exportSavedFiles(account: string, rows: ArchiveRow[], check: () => void) {
  const result: BackupFile[] = [];
  let total = 0;
  for (const file of referencedFiles(rows).values()) {
    check();
    const cipher = await savedFile(account, file.hash);
    if (!cipher) continue;
    total += cipher.size;
    if (total > MAX_BACKUP_FILE_BYTES)
      throw new Error(
        'Offline files exceed 64 MiB. Export history separately or keep fewer files offline.',
      );
    await decryptFile(file, cipher);
    result.push({ hash: file.hash, data: await encodeBlob(cipher) });
  }
  check();
  return result;
}
export async function restoreSavedFiles(
  account: string,
  rows: ArchiveRow[],
  entries: unknown,
  check: () => void,
) {
  if (entries === undefined) return;
  if (!Array.isArray(entries)) throw new Error('Invalid offline file list.');
  const references = referencedFiles(rows),
    files = new Map<string, Blob>();
  let total = 0;
  for (const entry of entries) {
    check();
    const file = references.get(entry?.hash);
    if (
      !file ||
      files.has(file.hash) ||
      file.bytes <= 0 ||
      file.bytes > BLOSSOM_MEDIA_MAX_BYTES ||
      typeof entry.data !== 'string' ||
      entry.data.length !== 4 * Math.ceil((file.bytes + 16) / 3)
    )
      throw new Error('Invalid offline attachment in backup.');
    total += file.bytes + 16;
    if (total > MAX_BACKUP_FILE_BYTES)
      throw new Error('Offline files exceed the backup size limit.');
    const cipher = new Blob([Uint8Array.from(atob(entry.data), (c) => c.charCodeAt(0))]);
    await decryptFile(file, cipher);
    files.set(file.hash, cipher);
  }
  if (files.size) await saveFiles(account, files, check);
}
const encoder = new TextEncoder();
const magic = encoder.encode('ANAGRAM-BACKUP-1');
async function backupKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 12) throw new Error('Use at least 12 characters for the backup password.');
  const raw = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function sealBackup(data: unknown, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: magic },
    await backupKey(password, salt),
    encoder.encode(JSON.stringify(data)),
  );
  return new Blob([magic, salt, iv, cipher], { type: 'application/octet-stream' });
}
export async function openBackup(blob: Blob, password: string) {
  const data = new Uint8Array(await blob.arrayBuffer());
  if (!magic.every((byte, i) => data[i] === byte)) throw new Error('Unknown backup format.');
  const salt = data.slice(magic.length, magic.length + 16),
    iv = data.slice(magic.length + 16, magic.length + 28);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: magic },
    await backupKey(password, salt),
    data.slice(magic.length + 28),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
export function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name.replace(/[\\/\x00-\x1f]/g, '_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
