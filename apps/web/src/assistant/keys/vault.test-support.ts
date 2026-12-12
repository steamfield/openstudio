/** Fresh browser vault modules and inspection of their separate IndexedDB database. */
import { type IDBPDatabase, openDB } from 'idb';
import { vi } from 'vitest';
import { KEYS_DATABASE } from './vault-names';

let reload = 0;
export async function reloadVault(): Promise<typeof import('./vault')> {
  vi.resetModules();
  // Browser ESM retains its native cache after resetModules, so use a fresh URL too.
  return import(/* @vite-ignore */ `./vault.ts?reload=${++reload}`);
}

export async function inspectDatabase<T>(inspect: (db: IDBPDatabase) => Promise<T>): Promise<T> {
  const db = await openDB(KEYS_DATABASE);
  try {
    return await inspect(db);
  } finally {
    db.close();
  }
}
