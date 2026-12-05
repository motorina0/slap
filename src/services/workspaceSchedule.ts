import { rememberAccountDatabase } from '#src/utils/indexedDbStorage.ts';

export interface ScheduledMessage {
  id: string;
  space: string;
  at: number;
  ciphertext: string;
  state: 'queued' | 'review';
}

// Claims, cancellations and additions are serialized by IndexedDB across tabs.
// Mark a message for review before handing it to the ordinary outbound queue.
// Closing a tab during an ambiguous send must never cause another automatic send.
async function transaction<T>(
  account: string,
  mode: IDBTransactionMode,
  action: (
    store: IDBObjectStore,
    result: (value: T) => void,
    fail: (reason: Error) => void,
  ) => void,
): Promise<T> {
  const name = 'slap-scheduled-' + account;
  rememberAccountDatabase(name);
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('messages', { keyPath: 'id' }).createIndex('space', 'space');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('messages', mode);
      let value: T, error: Error;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () =>
        reject(error ?? tx.error ?? new Error('Local schedule could not be saved.'));
      action(
        tx.objectStore('messages'),
        (v) => {
          value = v;
        },
        (e) => {
          error = e;
          tx.abort();
        },
      );
    });
  } finally {
    db.close();
  }
}

export function addScheduled(account: string, entry: ScheduledMessage) {
  return transaction<void>(account, 'readwrite', (store, _, fail) => {
    const count = store.count();
    count.onsuccess = () => {
      if (count.result >= 100) fail(new Error('Remove an earlier scheduled message first.'));
      else store.add(entry);
    };
  });
}
export function listScheduled(account: string, space: string) {
  return transaction<ScheduledMessage[]>(account, 'readonly', (store, result) => {
    const req = store.index('space').getAll(space, 100);
    req.onsuccess = () => result(req.result.sort((a, b) => a.at - b.at));
  });
}
export function changeScheduled(
  account: string,
  id: string,
  expected: ScheduledMessage['state'],
  action: 'claim' | 'remove',
) {
  return transaction<boolean>(account, 'readwrite', (store, result) => {
    const req = store.get(id);
    req.onsuccess = () => {
      const entry = req.result as ScheduledMessage | undefined;
      if (
        !entry ||
        entry.state !== expected ||
        (action === 'claim' && (entry.state !== 'queued' || entry.at > Date.now()))
      )
        return result(false);
      if (action === 'claim') store.put({ ...entry, state: 'review' });
      else store.delete(id);
      result(true);
    };
  });
}
