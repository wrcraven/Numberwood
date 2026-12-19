/** IndexedDB backend: one object store, one slot record, read-modify-write in a single transaction. */
import type { SaveBackend, StoredSlot } from './save.ts';

const DB_NAME = 'numberwood';
const STORE = 'saves';
const EMPTY: StoredSlot = { current: null, previous: null };

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}

function openDb(): Promise<IDBDatabase> {
  const open = indexedDB.open(DB_NAME, 1);
  open.onupgradeneeded = () => {
    if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
  };
  return req(open);
}

const asSlot = (v: unknown): StoredSlot => {
  if (typeof v !== 'object' || v === null) return EMPTY;
  const o = v as Record<string, unknown>;
  return {
    current: typeof o.current === 'string' ? o.current : null,
    previous: typeof o.previous === 'string' ? o.previous : null,
  };
};

/**
 * Browsers can drop the database connection while the page sleeps (Safari:
 * "Connection to Indexed Database server lost" after the phone locks or the
 * tab is put away); every later write then fails. A failed read or write
 * opens the database again and tries once more, so one lost connection never
 * turns into a stream of failed saves.
 */
export async function openIndexedDbBackend(slotId = 'slot1'): Promise<SaveBackend> {
  let db = await openDb();
  let lost = false;
  const watch = (d: IDBDatabase) => {
    d.onclose = () => { lost = true; };
    d.onversionchange = () => { d.close(); lost = true; };
  };
  watch(db);
  const fresh = async () => {
    try { db.close(); } catch { /* already closed */ }
    db = await openDb();
    watch(db);
    lost = false;
  };
  const withRetry = async <T>(run: () => Promise<T>): Promise<T> => {
    if (lost) await fresh();
    try {
      return await run();
    } catch {
      await fresh();
      return run();
    }
  };

  const readOnce = async (): Promise<StoredSlot> => {
    const tx = db.transaction(STORE, 'readonly');
    return asSlot(await req(tx.objectStore(STORE).get(slotId)));
  };
  const updateOnce = (decide: (slot: StoredSlot) => StoredSlot | null): Promise<boolean> =>
    new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      let wrote = false;
      const get = store.get(slotId);
      get.onsuccess = () => {
        const next = decide(asSlot(get.result));
        if (next) {
          store.put(next, slotId);
          wrote = true;
        }
      };
      tx.oncomplete = () => resolve(wrote);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });

  return {
    read: () => withRetry(readOnce),
    update: (decide) => withRetry(() => updateOnce(decide)),
  };
}
