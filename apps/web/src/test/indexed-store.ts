import { openDB, unwrap } from 'idb';
import { onTestFinished } from 'vitest';
import { createIndexedDbStore } from '../store/indexeddb-store';
import { LIBRARY_VERSION, upgradeLibrary } from '../store/open-store';

/** Opens a real IndexedDB adapter, with the app's schema, over the browser API supplied by fake-indexeddb. */
export async function indexedStore() {
  const db = await openDB(crypto.randomUUID(), LIBRARY_VERSION, {
    upgrade(db, oldVersion) {
      upgradeLibrary(unwrap(db), oldVersion);
    },
  });
  onTestFinished(() => db.close());
  return createIndexedDbStore(db);
}
