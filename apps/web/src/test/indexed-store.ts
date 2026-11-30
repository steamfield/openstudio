import { openDB } from 'idb';
import { onTestFinished } from 'vitest';
import { createIndexedDbStore } from '../store/indexeddb-store';

/** Opens a real IndexedDB adapter over the browser API supplied by fake-indexeddb. */
export async function indexedStore() {
  const db = await openDB(crypto.randomUUID(), 1, {
    upgrade(db) {
      db.createObjectStore('meta', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      db.createObjectStore('bodies', { keyPath: 'id' });
    },
  });
  onTestFinished(() => db.close());
  return createIndexedDbStore(db);
}
