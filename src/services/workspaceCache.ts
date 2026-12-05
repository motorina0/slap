import { rememberAccountDatabase } from '#src/utils/indexedDbStorage.ts';
import type { NostrEvent } from '#src/lib/nostr/client.ts';

// Cache only signed ciphertext. Readers run the same signature, recipient,
// current epoch and directory checks as live relay deliveries.
async function openCache(account: string, store = 'events') {
  const name = (store === 'events' ? 'slap-workspaces-' : 'slap-files-') + account;
  rememberAccountDatabase(name);
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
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

// Store only authenticated attachment ciphertext, indexed by its content hash.
export async function savedFile(account: string, hash: string): Promise<Blob | undefined> {
  const db = await openCache(account, 'files');
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const read = db.transaction('files').objectStore('files').get(hash);
      read.onsuccess = () => {
        const value = read.result;
        resolve(value instanceof ArrayBuffer ? new Blob([value]) : value);
      };
      read.onerror = () => reject(read.error);
    });
  } finally {
    db.close();
  }
}
export async function saveFiles(
  account: string,
  files: Map<string, Blob | undefined>,
  check: () => void,
) {
  // WebKit can reject Blob writes in private browsing contexts. ArrayBuffers
  // use the ordinary structured-clone path and contain the same ciphertext.
  const values = new Map<string, ArrayBuffer | undefined>();
  for (const [hash, ciphertext] of files) {
    check();
    values.set(hash, await ciphertext?.arrayBuffer());
  }
  check();
  const db = await openCache(account, 'files');
  try {
    check();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite'),
        store = tx.objectStore('files');
      for (const [hash, ciphertext] of values) {
        if (ciphertext) store.put(ciphertext, hash);
        else store.delete(hash);
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
