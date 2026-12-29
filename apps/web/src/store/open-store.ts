/** Opens the active chart library: a served one the page names, or the browser's own. */

import { createHttpStore, type StoreToken } from '@openstudio/library/http-store';
import type { ServerTag, StoreLocation } from '@openstudio/library/location';
import { createMemoryStore } from '@openstudio/library/memory-store';
import type { ChartStore } from '@openstudio/library/types';
import { wrap } from 'idb';
import { forgetMember, memberHint } from './demo-mode';
import {
  type DemoSession,
  DemoSessionUnavailableError,
  fetchDemoSession,
  refreshDemoToken,
} from './demo-session';
import { CATALOGUE_STORE } from './indexed-projects';
import { createIndexedDbStore } from './indexeddb-store';
import { createServedToken } from './served-token';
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

function servedLibrary(tag: ServerTag, token: StoreToken) {
  return {
    store: createHttpStore(globalThis.location.origin, {
      fetch: globalThis.fetch.bind(globalThis),
      token,
    }),
    token,
    ...(tag.mode === 'accounts' && tag.memberId && { memberId: tag.memberId }),
    unavailableReason: null,
    location:
      tag.mode === 'accounts'
        ? ({ kind: 'server', host: tag.folder } as const)
        : ({ kind: 'folder', path: tag.folder } as const),
  };
}

function injectedToken(tag: ServerTag, onFolderChange?: () => void): StoreToken {
  const fetch = globalThis.fetch.bind(globalThis);
  return createServedToken(
    tag.token,
    async (signal) => {
      const refreshed = await refreshServerTag(tag.folder, fetch, signal);
      if (refreshed.status === 'ready') {
        const next = refreshed.tag;
        if (next.mode !== tag.mode) return { status: 'changed' };
        if (tag.mode === 'accounts') {
          if (!tag.memberId || !next.memberId) return { status: 'unavailable' };
          if (next.memberId !== tag.memberId) return { status: 'changed' };
        }
        return { status: 'ready', token: next.token };
      }
      return { status: refreshed.status === 'different-folder' ? 'changed' : 'unavailable' };
    },
    onFolderChange,
  );
}

function demoToken(session: DemoSession & { status: 'member' }, onChange?: () => void) {
  const fetch = globalThis.fetch.bind(globalThis);
  return createServedToken(
    session.tag.token,
    (signal) => refreshDemoToken(session.member.id, fetch, signal),
    onChange,
  );
}

/**
 * Opens the library this page names: the injected server tag's, the demo server's after
 * `GET /me` confirms a remembered sign-in, or the browser's, falling back to memory if it cannot
 * open. `onVersionChange` runs after the database closes for another tab's upgrade, and
 * `onFolderChange` when a served library turns out to belong to another folder or member.
 * @throws DemoSessionUnavailableError when a remembered demo sign-in cannot be confirmed or
 * refused, so the page stops instead of opening a different library.
 */
export async function openStore(
  factory?: IDBFactory,
  options?: { onVersionChange?: () => void; onFolderChange?: () => void },
): Promise<{
  store: ChartStore;
  unavailableReason: string | null;
  location: StoreLocation;
  token?: StoreToken;
  memberId?: string;
}> {
  const { present, tag } = readDocumentServerTag();
  if (present) {
    if (!tag)
      return {
        store: createMemoryStore(),
        unavailableReason: 'OpenStudio sent a page it could not read. Reload the page.',
        location: { kind: 'browser' },
      };
    return servedLibrary(tag, injectedToken(tag, options?.onFolderChange));
  }
  if (!memberHint()) return openBrowserStore(factory, options);
  const session = await fetchDemoSession(globalThis.fetch.bind(globalThis));
  if (session.status === 'unavailable') throw new DemoSessionUnavailableError(session.reason);
  if (session.status === 'member')
    return servedLibrary(
      { ...session.tag, memberId: session.member.id },
      demoToken(session, options?.onFolderChange),
    );
  forgetMember();
  return openBrowserStore(factory, options);
}

/** Open the local library independently, including while the active library is on a server. */
export async function openBrowserStore(
  factory?: IDBFactory,
  options?: { onVersionChange?: () => void; signal?: AbortSignal },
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
        if (options?.signal?.aborted) db.close();
        else options?.signal?.addEventListener('abort', () => db.close(), { once: true });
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
