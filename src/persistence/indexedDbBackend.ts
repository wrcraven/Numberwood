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

export async function openIndexedDbBackend(slotId = 'slot1'): Promise<SaveBackend> {
  const open = indexedDB.open(DB_NAME, 1);
  open.onupgradeneeded = () => {
    if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
  };
  const db = await req(open);

  const asSlot = (v: unknown): StoredSlot => {
    if (typeof v !== 'object' || v === null) return EMPTY;
    const o = v as Record<string, unknown>;
    return {
      current: typeof o.current === 'string' ? o.current : null,
      previous: typeof o.previous === 'string' ? o.previous : null,
    };
  };

  return {
    async read() {
      const tx = db.transaction(STORE, 'readonly');
      return asSlot(await req(tx.objectStore(STORE).get(slotId)));
    },
    update(decide) {
      return new Promise<boolean>((resolve, reject) => {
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
    },
  };
}
