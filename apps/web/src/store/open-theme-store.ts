import { parseTheme } from '@openstudio/core/theme/parse';
import { BUILT_IN_IDS } from '@openstudio/core/theme/types';
import { type IDBPDatabase, type IDBPTransaction, unwrap, wrap } from 'idb';
import { StoreFullError, StoreUnavailableError } from './errors';
import { StaleThemeError, ThemeNotAllowedError, ThemeNotFoundError } from './theme-errors';
import type { ThemeMeta, ThemeRecord, ThemeStore } from './theme-types';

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
}
interface AssetEntry {
  id: string;
  file: Blob;
  addedAt: number;
}

function bodyStatus(body: string): ThemeMeta['status'] {
  try {
    const value: unknown = JSON.parse(body);
    if (
      value &&
      typeof value === 'object' &&
      'version' in value &&
      typeof value.version === 'number' &&
      value.version > 1
    )
      return 'newer';
    parseTheme(value);
    return 'ok';
  } catch {
    // Invalid bodies remain in the library so they can be recovered or removed.
    return 'damaged';
  }
}

function assetIds(body: string): string[] {
  try {
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || !('fonts' in value) || !Array.isArray(value.fonts))
      return [];
    return [
      ...new Set(
        value.fonts.flatMap((font: unknown) =>
          font && typeof font === 'object' && 'assetId' in font && typeof font.assetId === 'string'
            ? [font.assetId]
            : [],
        ),
      ),
    ];
  } catch {
    // An unparsable body cannot name any recoverable asset references.
    return [];
  }
}

function checkedMeta(record: ThemeRecord, revision: number): ThemeMeta {
  return {
    ...structuredClone(record.meta),
    revision,
    status: bodyStatus(record.body),
    assetIds: assetIds(record.body),
    editable: true,
  };
}

function allowWrite(id: string) {
  if (BUILT_IN_IDS.some((builtIn) => builtIn === id)) throw new ThemeNotAllowedError();
}

function checkRevision(current: ThemeMeta | null, expected: number | null | undefined) {
  if (expected !== undefined && expected !== (current?.revision ?? null))
    throw new StaleThemeError('This theme was changed in another tab.', structuredClone(current));
}

async function hash(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function storeError(error: unknown, transactionError?: DOMException | null): Error {
  if (
    error instanceof StaleThemeError ||
    error instanceof ThemeNotFoundError ||
    error instanceof ThemeNotAllowedError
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

async function collect(tx: ThemeTransaction<'readwrite'>, candidates: string[]) {
  const bodies: BodyEntry[] = await tx.objectStore('themeBodies').getAll();
  const referenced = new Set(bodies.flatMap(({ body }) => assetIds(body)));
  for (const id of candidates)
    if (!referenced.has(id)) await tx.objectStore('themeAssets').delete(id);
}

/** A theme store over an open `openstudio-themes` database. */
export function createIndexedDbThemeStore(db: IDBDatabase): ThemeStore {
  const database = wrap(db);
  return {
    kind: 'indexeddb',
    list() {
      return transaction(database, ['themes', 'themeBodies'], 'readonly', async (tx) => {
        const metas: ThemeMeta[] = await tx.objectStore('themes').getAll();
        return Promise.all(
          metas.map(async (meta) => {
            const entry: BodyEntry | undefined = await tx.objectStore('themeBodies').get(meta.id);
            return checkedMeta({ meta, body: entry?.body ?? '' }, meta.revision);
          }),
        );
      });
    },
    get(id) {
      return transaction(database, ['themes', 'themeBodies'], 'readonly', async (tx) => {
        const meta: ThemeMeta | undefined = await tx.objectStore('themes').get(id);
        const entry: BodyEntry | undefined = await tx.objectStore('themeBodies').get(id);
        return meta && entry
          ? { meta: checkedMeta({ meta, body: entry.body }, meta.revision), body: entry.body }
          : null;
      });
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      allowWrite(input.meta.id);
      return transaction(
        database,
        ['themes', 'themeBodies', 'themeAssets'],
        'readwrite',
        async (tx) => {
          const metas = tx.objectStore('themes');
          const bodies = tx.objectStore('themeBodies');
          const current: ThemeMeta | undefined = await metas.get(input.meta.id);
          checkRevision(current ?? null, expectedRevision);
          const previous: BodyEntry | undefined = await bodies.get(input.meta.id);
          const meta = checkedMeta(input, (current?.revision ?? 0) + 1);
          await metas.put(meta);
          await bodies.put({ id: meta.id, body: input.body });
          await collect(tx, assetIds(previous?.body ?? ''));
          return meta;
        },
      );
    },
    async delete(id, { expectedRevision } = {}) {
      allowWrite(id);
      return transaction(
        database,
        ['themes', 'themeBodies', 'themeAssets'],
        'readwrite',
        async (tx) => {
          const current: ThemeMeta | undefined = await tx.objectStore('themes').get(id);
          if (!current) throw new ThemeNotFoundError(id);
          checkRevision(current, expectedRevision);
          const previous: BodyEntry | undefined = await tx.objectStore('themeBodies').get(id);
          await tx.objectStore('themes').delete(id);
          await tx.objectStore('themeBodies').delete(id);
          await collect(tx, assetIds(previous?.body ?? ''));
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
      const id = await hash(file);
      await transaction(database, ['themeAssets'], 'readwrite', async (tx) => {
        await tx.objectStore('themeAssets').put({ id, file, addedAt: Date.now() });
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

/** A theme store that lives in memory for this page only. */
export function createMemoryThemeStore(): ThemeStore {
  const records = new Map<string, ThemeRecord>();
  const assets = new Map<string, AssetEntry>();
  let defaultId: string | null = null;
  function collectPrevious(previous?: ThemeRecord) {
    const referenced = new Set([...records.values()].flatMap(({ body }) => assetIds(body)));
    for (const id of assetIds(previous?.body ?? '')) if (!referenced.has(id)) assets.delete(id);
  }
  return {
    kind: 'memory',
    async list() {
      return [...records.values()].map(({ meta, body }) =>
        checkedMeta({ meta, body }, meta.revision),
      );
    },
    async get(id) {
      return structuredClone(records.get(id) ?? null);
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      allowWrite(input.meta.id);
      const previous = records.get(input.meta.id);
      checkRevision(previous?.meta ?? null, expectedRevision);
      const meta = checkedMeta(input, (previous?.meta.revision ?? 0) + 1);
      records.set(meta.id, { meta, body: input.body });
      collectPrevious(previous);
      return structuredClone(meta);
    },
    async delete(id, { expectedRevision } = {}) {
      allowWrite(id);
      const previous = records.get(id);
      if (!previous) throw new ThemeNotFoundError(id);
      checkRevision(previous.meta, expectedRevision);
      records.delete(id);
      collectPrevious(previous);
    },
    async getDefaultId() {
      return defaultId;
    },
    async setDefaultId(id) {
      defaultId = id;
    },
    async putAsset(file) {
      const id = await hash(file);
      assets.set(id, { id, file, addedAt: Date.now() });
      return id;
    },
    async getAsset(id) {
      return assets.get(id)?.file ?? null;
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
  options?: { onVersionChange?: () => void },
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
        try {
          await transaction(db, ['themeBodies', 'themeAssets'], 'readwrite', async (tx) => {
            const assets: AssetEntry[] = await tx.objectStore('themeAssets').getAll();
            await collect(
              tx,
              assets.filter(({ addedAt }) => addedAt < Date.now() - DAY).map(({ id }) => id),
            );
          });
        } catch (error) {
          db.close();
          throw error;
        }
        return { themes: createIndexedDbThemeStore(unwrap(db)), themesUnavailableReason: null };
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'VersionError') reason = NEWER;
    else console.warn('IndexedDB could not open the theme library.', error);
  }
  return { themes: createMemoryThemeStore(), themesUnavailableReason: reason };
}
