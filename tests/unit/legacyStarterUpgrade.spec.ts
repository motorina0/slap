import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { chatDataService } from '#src/services/chatDataService.ts';
import { PublicGroupData } from '#src/services/publicGroupData.ts';

const bot = '9b7232eb4c5b90a37fa2cb5bf0d9a9baadc52c676f9c2138d7f99551ceb0b1d2';
const address =
  '34550:c1fc7771f5fa418fd3ac49221a18f19b42ccb7a663da8f04cbbf6c08c80d20b1:c609a674-94c2-4af3-a810-ffbbdd7ac4cb';
const account = '1'.repeat(64);

beforeEach(() => {
  const factory = new IDBFactory();
  vi.stubGlobal('indexedDB', factory);
  vi.stubGlobal('window', { indexedDB: factory });
});
afterEach(async () => {
  await chatDataService.clearAllData();
  vi.unstubAllGlobals();
});

async function legacyDatabase(name: string, seed: (db: IDBDatabase) => void) {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 5);
    request.onupgradeneeded = () => seed(request.result);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
}
it.each(['untouched', 'history', 'renamed', 'blocked'])(
  'upgrades a %s legacy bot chat',
  async (usage) => {
    const date = '2026-01-01T10:00:00.000Z';
    await legacyDatabase('chat-data-indexeddb-v2', (db) => {
      db.createObjectStore('chats', { keyPath: 'public_key' }).put({
        public_key: bot,
        name: usage === 'renamed' ? 'Saved contact' : 'Dad Jokes (Example Anagram Bot)',
        type: 'user',
        last_message: '',
        last_message_at: date,
        unread_count: 0,
        meta: {
          accepted_at: date,
          inbox_state: usage === 'blocked' ? 'blocked' : 'accepted',
          avatar: 'DJ',
        },
      });
      const messages = db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true });
      if (usage === 'history')
        messages.put({
          chat_public_key: bot,
          author_public_key: account,
          message: 'Keep this conversation',
          created_at: date,
          meta: {},
        });
    });
    const chat = await chatDataService.getChatByPublicKey(bot);
    expect(!!chat).toBe(usage !== 'untouched');
    if (usage === 'history')
      expect((await chatDataService.listLatestMessages(bot, 1)).rows[0].message).toBe(
        'Keep this conversation',
      );
  },
);

it.each(['untouched', 'opened', 'muted', 'rejoined', 'history'])(
  'upgrades a %s legacy public membership',
  async (usage) => {
    await legacyDatabase('anagram-public-groups-' + account, (db) => {
      const messages = db.createObjectStore('messages', { keyPath: ['room', 'id'] });
      if (usage === 'history') messages.put({ room: address, id: 'existing' });
      db.createObjectStore('rooms', { keyPath: 'address' }).put({
        address,
        room: { event: { id: '56964b136b3ff2b5d8c4927ca81099d7c2ccfd8382c57fb0523c0a254588d3a5' } },
        joined: true,
        updated: usage === 'rejoined' ? 100 : 0,
        activitySince: 20,
        ...(usage === 'opened' ? { readAt: 50 } : {}),
        ...(usage === 'muted' ? { muted: true } : {}),
      });
    });
    const db = new PublicGroupData(account);
    try {
      expect(!!(await db.get(address))).toBe(usage !== 'untouched');
    } finally {
      await db.close();
    }
  },
);
