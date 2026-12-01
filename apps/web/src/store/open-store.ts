/** Opens the library database or supplies a page-local store with an explanation. */

import { createHttpStore } from '@openstudio/library/http-store';
import { readServerTag, type StoreLocation } from '@openstudio/library/location';
import { createMemoryStore } from '@openstudio/library/memory-store';
import type { ChartStore } from '@openstudio/library/types';
import { wrap } from 'idb';
import { createIndexedDbStore } from './indexeddb-store';

/** Database shared by the library and browser harness. */
export const LIBRARY_DB = 'openstudio';

const UNAVAILABLE = 'This browser is not keeping charts. Download projects to save your work.';
const NEWER_LIBRARY =
  'This library was upgraded by a newer OpenStudio. Update this install to open it.';
const OPEN_TIMEOUT_MS = 5_000;

async function openDatabase(factory: IDBFactory) {
  const request = factory.open(LIBRARY_DB, 1);
  request.addEventListener('upgradeneeded', () => {
    const db = request.result;
    db.createObjectStore('meta', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
    db.createObjectStore('bodies', { keyPath: 'id' });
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
  options?: { onVersionChange?: () => void },
): Promise<{ store: ChartStore; unavailableReason: string | null; location: StoreLocation }> {
  const content =
    globalThis.document?.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')
      ?.content ?? null;
  if (content !== null) {
    const tag = readServerTag(content);
    if (!tag)
      return {
        store: createMemoryStore(),
        unavailableReason: 'OpenStudio sent a page it could not read. Reload the page.',
        location: { kind: 'browser' },
      };
    return {
      store: createHttpStore(globalThis.location.origin, {
        fetch: globalThis.fetch.bind(globalThis),
        token: tag.token,
        async reloadToken() {
          const response = await globalThis.fetch('./');
          if (!response.ok) return null;
          const page = new DOMParser().parseFromString(await response.text(), 'text/html');
          const refreshed = readServerTag(
            page.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.content ?? null,
          );
          return refreshed?.folder === tag.folder ? refreshed.token : null;
        },
      }),
      unavailableReason: null,
      location: { kind: 'folder', path: tag.folder },
    };
  }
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
