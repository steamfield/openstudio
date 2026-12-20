/** Opens the browser theme library and implements its IndexedDB adapter. */

import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import {
  allowWrite,
  assetTime,
  bodyTime,
  checkedMeta,
  checkRevision,
  hashAsset,
  incomingMeta,
  themeAssetIds,
} from '@openstudio/library/theme-record';
import type { ThemeMeta, ThemeStore } from '@openstudio/library/theme-types';
import { type IDBPDatabase, type IDBPTransaction, unwrap, wrap } from 'idb';

/** The theme database's name. The only module that opens it is this one. */
export const THEMES_DB = 'openstudio-themes';
const UNAVAILABLE = 'This browser is not keeping themes. Export themes to save them.';
const NEWER = 'This browser holds themes from a newer version of OpenStudio. Reload to use them.';
const DAY = 24 * 60 * 60 * 1000;
type StoreName = 'themes' | 'themeBodies' | 'themeAssets' | 'settings';
type Mode = 'readonly' | 'readwrite';
type ThemeTransaction<M extends Mode> = IDBPTransaction<unknown, StoreName[], M>;
interface BodyEntry {
  id: string;
  body: string;
  storedAt: number;
}
type StoredThemeMeta = ThemeMeta & { deletedAt?: number };
interface AssetEntry {
  id: string;
  file: Blob;
  addedAt: number;
}

function storeError(error: unknown, transactionError?: DOMException | null): Error {
  if (
    error instanceof StaleThemeError ||
    error instanceof ThemeNotFoundError ||
    error instanceof ThemeNotAllowedError ||
    error instanceof ThemeFormatError ||
    error instanceof ThemeAssetMissingError
  )
    return error;
  const quota = [error, transactionError].find(
    (cause) => cause instanceof DOMException && cause.name === 'QuotaExceededError',
  );
  if (quota) return new StoreFullError('This browser is out of space.', { cause: quota });
  return new StoreUnavailableError('This browser could not access the theme library.', {
    cause:
      error instanceof DOMException && error.name === 'AbortError'
        ? (transactionError ?? error)
        : error,
  });
}

async function transaction<M extends Mode, T>(
  db: IDBPDatabase,
  stores: StoreName[],
  mode: M,
  operation: (tx: ThemeTransaction<M>) => Promise<T>,
): Promise<T> {
  let tx: ThemeTransaction<M> | undefined;
  try {
    tx = db.transaction(stores, mode);
    const [, value] = await Promise.all([tx.done, operation(tx)]);
    return value;
  } catch (error) {
    if (tx) {
      try {
        tx.abort();
      } catch (cause) {
        if (!(cause instanceof DOMException && cause.name === 'InvalidStateError'))
          throw storeError(
            new AggregateError([error, cause], 'The theme transaction could not abort.'),
          );
      }
      await Promise.allSettled([tx.done]);
    }
    throw storeError(error, tx?.error);
  }
}

async function collect(
  tx: ThemeTransaction<'readwrite'>,
  candidates: string[],
  uploadedBefore = Number.POSITIVE_INFINITY,
) {
  const bodies: BodyEntry[] = await tx.objectStore('themeBodies').getAll();
  const referenced = new Set(bodies.flatMap(({ body }) => themeAssetIds(body)));
  for (const id of candidates) {
    const asset: AssetEntry | undefined = await tx.objectStore('themeAssets').get(id);
    if (asset && asset.addedAt <= uploadedBefore && !referenced.has(id))
      await tx.objectStore('themeAssets').delete(id);
  }
}

/** Creates a theme store over an open `openstudio-themes` database.
 * @throws StoreUnavailableError or StoreFullError from storage operations.
 * @throws ThemeNotAllowedError, ThemeFormatError, ThemeAssetMissingError or StaleThemeError from put.
 * @throws ThemeNotAllowedError, ThemeNotFoundError or StaleThemeError from delete.
 * @throws When reading or hashing asset bytes fails in putAsset.
 */
export function createIndexedDbThemeStore(db: IDBDatabase): ThemeStore {
  const database = wrap(db);
  return {
    kind: 'indexeddb',
    list() {
      return transaction(database, ['themes', 'themeBodies'], 'readonly', async (tx) => {
        const metas: StoredThemeMeta[] = await tx.objectStore('themes').getAll();
        return Promise.all(
          metas
            .filter((meta) => meta.deletedAt === undefined)
            .map(async (meta) => {
              const entry: BodyEntry | undefined = await tx.objectStore('themeBodies').get(meta.id);
              const body = entry?.body ?? '';
              return { meta: checkedMeta({ meta, body }, meta.revision), body };
            }),
        );
      });
    },
    get(id) {
      return transaction(database, ['themes', 'themeBodies'], 'readonly', async (tx) => {
        const meta: StoredThemeMeta | undefined = await tx.objectStore('themes').get(id);
        const entry: BodyEntry | undefined = await tx.objectStore('themeBodies').get(id);
        const body = entry?.body ?? '';
        return meta && meta.deletedAt === undefined
          ? { meta: checkedMeta({ meta, body }, meta.revision), body }
          : null;
      });
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      const incoming = incomingMeta(input);
      return transaction(
        database,
        ['themes', 'themeBodies', 'themeAssets'],
        'readwrite',
        async (tx) => {
          const metas = tx.objectStore('themes');
          const bodies = tx.objectStore('themeBodies');
          const current: StoredThemeMeta | undefined = await metas.get(input.meta.id);
          const previous: BodyEntry | undefined = await bodies.get(input.meta.id);
          checkRevision(
            current && current.deletedAt === undefined && previous
              ? checkedMeta({ meta: current, body: previous.body }, current.revision)
              : (current ?? null),
            expectedRevision,
          );
          const meta = { ...incoming, revision: (current?.revision ?? 0) + 1 };
          const assets: (AssetEntry | undefined)[] = await Promise.all(
            meta.assetIds.map((id) => tx.objectStore('themeAssets').get(id)),
          );
          const missing = meta.assetIds.filter((_id, index) => assets[index] === undefined);
          if (missing.length > 0) throw new ThemeAssetMissingError(missing);
          await metas.put(meta);
          await bodies.put({
            id: meta.id,
            body: input.body,
            storedAt: bodyTime(assets, Date.now()),
          });
          await collect(tx, themeAssetIds(previous?.body ?? ''), previous?.storedAt ?? 0);
          return meta;
        },
      );
    },
    async delete(id, { expectedRevision } = {}) {
      allowWrite(id);
      return transaction(
        database,
        ['themes', 'themeBodies', 'themeAssets', 'settings'],
        'readwrite',
        async (tx) => {
          const current: StoredThemeMeta | undefined = await tx.objectStore('themes').get(id);
          if (!current || current.deletedAt !== undefined) throw new ThemeNotFoundError(id);
          const previous: BodyEntry | undefined = await tx.objectStore('themeBodies').get(id);
          checkRevision(
            previous
              ? checkedMeta({ meta: current, body: previous.body }, current.revision)
              : current,
            expectedRevision,
          );
          await tx.objectStore('themes').put({ ...current, deletedAt: Date.now() });
          await tx.objectStore('themeBodies').delete(id);
          const settings = tx.objectStore('settings');
          const entry: { id: string | null } | undefined = await settings.get('default');
          if (entry?.id === id) await settings.put({ id: null }, 'default');
          await collect(tx, themeAssetIds(previous?.body ?? ''), previous?.storedAt ?? 0);
        },
      );
    },
    getDefaultId() {
      return transaction(database, ['settings'], 'readonly', async (tx) => {
        const entry: { id: string | null } | undefined = await tx
          .objectStore('settings')
          .get('default');
        return entry?.id ?? null;
      });
    },
    setDefaultId(id) {
      return transaction(database, ['settings'], 'readwrite', async (tx) => {
        await tx.objectStore('settings').put({ id }, 'default');
      });
    },
    async putAsset(file) {
      const id = await hashAsset(file);
      await transaction(database, ['themeAssets', 'themeBodies'], 'readwrite', async (tx) => {
        const previous: AssetEntry | undefined = await tx.objectStore('themeAssets').get(id);
        const bodies: BodyEntry[] = await tx.objectStore('themeBodies').getAll();
        await tx
          .objectStore('themeAssets')
          .put({ id, file, addedAt: assetTime(id, bodies, previous, Date.now()) });
      });
      return id;
    },
    getAsset(id) {
      return transaction(database, ['themeAssets'], 'readonly', async (tx) => {
        const entry: AssetEntry | undefined = await tx.objectStore('themeAssets').get(id);
        return entry?.file ?? null;
      });
    },
  };
}

/**
 * Opens `openstudio-themes` at version 1. Never rejects: a failure gives a memory store and a
 * reason. A newer database (VersionError) gets its own reason. `onVersionChange` runs after the
 * database closes for another tab's upgrade.
 */
export async function openThemeStore(
  factory?: IDBFactory,
  options?: { onVersionChange?: () => void; signal?: AbortSignal },
): Promise<{ themes: ThemeStore; themesUnavailableReason: string | null }> {
  let reason = UNAVAILABLE;
  try {
    factory ??= globalThis.indexedDB;
    if (factory) {
      const request = factory.open(THEMES_DB, 1);
      request.addEventListener('upgradeneeded', () => {
        for (const name of ['themes', 'themeBodies', 'themeAssets'])
          request.result.createObjectStore(name, { keyPath: 'id' });
        request.result.createObjectStore('settings');
      });
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const opened = wrap(request).then((db) => {
        if (timedOut) db?.close();
        return db;
      });
      const deadline = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve(undefined);
        }, 5_000);
      });
      let db: IDBPDatabase | undefined;
      try {
        db = await Promise.race([opened, deadline]);
      } finally {
        clearTimeout(timer);
      }
      if (db) {
        db.addEventListener('versionchange', () => {
          db.close();
          options?.onVersionChange?.();
        });
        void transaction(db, ['themeBodies', 'themeAssets'], 'readwrite', async (tx) => {
          const assets: AssetEntry[] = await tx.objectStore('themeAssets').getAll();
          await collect(
            tx,
            assets.filter(({ addedAt }) => addedAt < Date.now() - DAY).map(({ id }) => id),
          );
        }).catch((cause: unknown) => {
          console.warn('This browser could not clear abandoned theme uploads.', cause);
        });
        if (options?.signal?.aborted) db.close();
        else options?.signal?.addEventListener('abort', () => db.close(), { once: true });
        return { themes: createIndexedDbThemeStore(unwrap(db)), themesUnavailableReason: null };
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'VersionError') reason = NEWER;
    else console.warn('IndexedDB could not open the theme library.', error);
  }
  return { themes: createMemoryThemeStore(), themesUnavailableReason: reason };
}
