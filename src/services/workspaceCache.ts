import { rememberAccountDatabase } from '#src/utils/indexedDbStorage.ts';
import type { NostrEvent } from '#src/lib/nostr/client.ts';

// Cache only signed ciphertext. Readers run the same signature, recipient,
// current epoch and directory checks as live relay deliveries.
async function openCache(account: string) {
  const name = 'slap-workspaces-' + account;
  rememberAccountDatabase(name);
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('events');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function readWorkspaceCache(account: string, keys: string[]) {
  const db = await openCache(account);
  try {
    const store = db.transaction('events').objectStore('events');
    return await Promise.all(
      keys.map(
        (key) =>
          new Promise<NostrEvent | undefined>((resolve, reject) => {
            const req = store.get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          }),
      ),
    );
  } finally {
    db.close();
  }
}

export async function cacheWorkspaceEvent(account: string, key: string, event: NostrEvent) {
  const db = await openCache(account);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('events', 'readwrite');
      const store = tx.objectStore('events');
      const read = store.get(key);
      read.onsuccess = () => {
        const old = read.result as NostrEvent | undefined;
        if (
          !old ||
          old.created_at < event.created_at ||
          (old.created_at === event.created_at && old.id! > event.id!)
        )
          store.put(event, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
