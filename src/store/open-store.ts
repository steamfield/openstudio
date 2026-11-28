import { wrap } from 'idb';
import { createIndexedDbStore } from './indexeddb-store';
import { createMemoryStore } from './memory-store';
import type { ChartStore } from './types';

/** Database shared by the library and browser harness. */
export const LIBRARY_DB = 'openstudio';

/** Opens the browser's chart store, falling back to memory if it cannot open. */
export async function openStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<{ store: ChartStore; unavailableReason: string | null }> {
  try {
    if (factory) {
      const request = factory.open(LIBRARY_DB, 1);
      request.addEventListener('upgradeneeded', () => {
        const db = request.result;
        db.createObjectStore('meta', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
        db.createObjectStore('bodies', { keyPath: 'id' });
      });
      const db = await wrap(request);
      if (db) {
        db.addEventListener('versionchange', () => db.close());
        return { store: createIndexedDbStore(db), unavailableReason: null };
      }
    }
  } catch {
    // The editor can still open charts in memory.
  }
  return {
    store: createMemoryStore(),
    unavailableReason: 'This browser is not keeping charts. Download projects to save your work.',
  };
}
