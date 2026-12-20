/** Opens the library database or supplies a page-local store with an explanation. */

import { StoreFolderChangedError } from '@openstudio/library/errors';
import { createHttpStore, type StoreToken } from '@openstudio/library/http-store';
import type { StoreLocation } from '@openstudio/library/location';
import { createMemoryStore } from '@openstudio/library/memory-store';
import type { ChartStore } from '@openstudio/library/types';
import { wrap } from 'idb';
import { CATALOGUE_STORE } from './indexed-projects';
import { createIndexedDbStore } from './indexeddb-store';
import { readDocumentServerTag, refreshServerTag } from './server-tag';

/** Database shared by the library and browser harness. */
export const LIBRARY_DB = 'openstudio';

const UNAVAILABLE = 'This browser is not keeping charts. Download projects to save your work.';
const NEWER_LIBRARY =
  'This library was upgraded by a newer OpenStudio. Update this install to open it.';
const OPEN_TIMEOUT_MS = 5_000;

/** The library schema this build reads: 1 holds charts, 2 adds the filing catalogue. */
export const LIBRARY_VERSION = 2;

/**
 * Brings a library database from `oldVersion` to {@link LIBRARY_VERSION} inside its upgrade
 * transaction, keeping every stored chart as it was.
 */
export function upgradeLibrary(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    db.createObjectStore('meta', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
    db.createObjectStore('bodies', { keyPath: 'id' });
  }
  if (oldVersion < 2) db.createObjectStore(CATALOGUE_STORE);
}

async function openDatabase(factory: IDBFactory) {
  const request = factory.open(LIBRARY_DB, LIBRARY_VERSION);
  request.addEventListener('upgradeneeded', (event) => {
    upgradeLibrary(request.result, event.oldVersion);
  });

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const opened = wrap(request).then((db) => {
    if (timedOut) db?.close();
    return db;
  });
  // A request queued behind a blocked upgrade or deletion gets no blocked event of its own.
  const deadline = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve(undefined);
    }, OPEN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([opened, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Opens the browser's chart store, falling back to memory if it cannot open. `onVersionChange`
 * runs after the database closes for another tab's upgrade.
 */
export async function openStore(
  factory?: IDBFactory,
  options?: { onVersionChange?: () => void; onFolderChange?: () => void },
): Promise<{
  store: ChartStore;
  unavailableReason: string | null;
  location: StoreLocation;
  token?: StoreToken;
}> {
  const { present, tag } = readDocumentServerTag();
  if (present) {
    if (!tag)
      return {
        store: createMemoryStore(),
        unavailableReason: 'OpenStudio sent a page it could not read. Reload the page.',
        location: { kind: 'browser' },
      };
    const fetch = globalThis.fetch.bind(globalThis);
    let value = tag.token;
    let changedFolder = false;
    let refreshing: Promise<string | null> | undefined;
    const token: StoreToken = {
      currentToken() {
        if (changedFolder) throw new StoreFolderChangedError();
        return value;
      },
      async refreshToken(rejected, signal) {
        signal?.throwIfAborted();
        if (changedFolder) throw new StoreFolderChangedError();
        if (value !== rejected) return value;
        const pending = (refreshing ??= (async () => {
          const refreshed = await refreshServerTag(tag.folder, fetch, signal);
          if (refreshed.status === 'different-folder') {
            changedFolder = true;
            options?.onFolderChange?.();
            throw new StoreFolderChangedError();
          }
          if (refreshed.status !== 'ready') return null;
          value = refreshed.tag.token;
          return value;
        })());
        try {
          return await pending;
        } finally {
          if (refreshing === pending) refreshing = undefined;
        }
      },
    };
    return {
      store: createHttpStore(globalThis.location.origin, {
        fetch,
        token,
      }),
      token,
      unavailableReason: null,
      location:
        tag.mode === 'accounts'
          ? { kind: 'server', host: tag.folder }
          : { kind: 'folder', path: tag.folder },
    };
  }
  return openBrowserStore(factory, options);
}

/** Open the local library independently, including while the active library is on a server. */
export async function openBrowserStore(
  factory?: IDBFactory,
  options?: { onVersionChange?: () => void },
): Promise<{ store: ChartStore; unavailableReason: string | null; location: StoreLocation }> {
  let unavailableReason = UNAVAILABLE;
  try {
    factory ??= globalThis.indexedDB;
    if (factory) {
      const db = await openDatabase(factory);
      if (db) {
        db.addEventListener('versionchange', () => {
          db.close();
          options?.onVersionChange?.();
        });
        return {
          store: createIndexedDbStore(db),
          unavailableReason: null,
          location: { kind: 'browser' },
        };
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'VersionError') {
      unavailableReason = NEWER_LIBRARY;
    } else {
      console.warn('IndexedDB could not open the chart library.', error);
    }
  }
  return { store: createMemoryStore(), unavailableReason, location: { kind: 'browser' } };
}
