import { parseTheme, ThemeFormatError } from '@openstudio/core/theme/parse';
import { BUILT_IN_IDS, type StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import { type IDBPDatabase, type IDBPTransaction, unwrap, wrap } from 'idb';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from './theme-errors';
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
  storedAt: number;
}
type StoredThemeMeta = ThemeMeta & { deletedAt?: number };
interface StoredThemeRecord extends BodyEntry {
  meta: StoredThemeMeta;
}
interface AssetEntry {
  id: string;
  file: Blob;
  addedAt: number;
}

function bodyState(body: string): { status: ThemeMeta['status']; theme: StudioTheme | null } {
  try {
    const value: unknown = JSON.parse(body);
    if (
      value &&
      typeof value === 'object' &&
      'version' in value &&
      typeof value.version === 'number' &&
      value.version > 1
    )
      return { status: 'newer', theme: null };
    return { status: 'ok', theme: parseTheme(value) };
  } catch {
    // Invalid bodies remain in the library so they can be recovered or removed.
    return { status: 'damaged', theme: null };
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
  const { status, theme } = bodyState(record.body);
  return {
    ...structuredClone(record.meta),
    revision,
    id: theme?.id ?? record.meta.id,
    name: theme?.name ?? record.meta.name,
    status,
    assetIds: assetIds(record.body),
    editable: true,
  };
}

function allowWrite(id: string) {
  if (BUILT_IN_IDS.some((builtIn) => builtIn === id)) throw new ThemeNotAllowedError();
}

function incomingMeta(record: ThemeRecord): ThemeMeta {
  allowWrite(record.meta.id);
  let value: unknown;
  try {
    value = JSON.parse(record.body);
  } catch (cause) {
    throw new ThemeFormatError('This theme is not valid JSON. Check the file and try again.', {
      cause,
    });
  }
  parseTheme(value);
  const meta = checkedMeta(record, 0);
  if (meta.id !== record.meta.id) {
    throw new ThemeFormatError(
      `The theme's "id" field must match its metadata id “${record.meta.id}” (received “${meta.id}”).`,
    );
  }
  return meta;
}

function checkRevision(current: StoredThemeMeta | null, expected: number | null | undefined) {
  const live = current?.deletedAt === undefined ? current : null;
  if (expected !== undefined && expected !== (live?.revision ?? null))
    throw new StaleThemeError('This theme was changed in another tab.', structuredClone(live));
}

function bodyTime(assets: (AssetEntry | undefined)[]): number {
  return assets.reduce((time, asset) => Math.max(time, asset?.addedAt ?? 0), Date.now());
}

function assetTime(id: string, bodies: BodyEntry[], previous?: AssetEntry): number {
  // Order a re-upload after the bodies using it, even within the same millisecond.
  return bodies.reduce(
    (time, entry) =>
      assetIds(entry.body).includes(id) ? Math.max(time, (entry.storedAt ?? 0) + 1) : time,
    Math.max(Date.now(), previous?.addedAt ?? 0),
  );
}

async function hash(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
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
  const referenced = new Set(bodies.flatMap(({ body }) => assetIds(body)));
  for (const id of candidates) {
    const asset: AssetEntry | undefined = await tx.objectStore('themeAssets').get(id);
    if (asset && asset.addedAt <= uploadedBefore && !referenced.has(id))
      await tx.objectStore('themeAssets').delete(id);
  }
}

/** A theme store over an open `openstudio-themes` database. */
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
          await bodies.put({ id: meta.id, body: input.body, storedAt: bodyTime(assets) });
          await collect(tx, assetIds(previous?.body ?? ''), previous?.storedAt ?? 0);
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
          await collect(tx, assetIds(previous?.body ?? ''), previous?.storedAt ?? 0);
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
      await transaction(database, ['themeAssets', 'themeBodies'], 'readwrite', async (tx) => {
        const previous: AssetEntry | undefined = await tx.objectStore('themeAssets').get(id);
        const bodies: BodyEntry[] = await tx.objectStore('themeBodies').getAll();
        await tx
          .objectStore('themeAssets')
          .put({ id, file, addedAt: assetTime(id, bodies, previous) });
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
  const records = new Map<string, StoredThemeRecord>();
  const assets = new Map<string, AssetEntry>();
  let defaultId: string | null = null;
  function collectPrevious(previous?: StoredThemeRecord) {
    const referenced = new Set([...records.values()].flatMap(({ body }) => assetIds(body)));
    for (const id of assetIds(previous?.body ?? '')) {
      const asset = assets.get(id);
      if (asset && asset.addedAt <= (previous?.storedAt ?? 0) && !referenced.has(id))
        assets.delete(id);
    }
  }
  return {
    kind: 'memory',
    async list() {
      return [...records.values()]
        .filter(({ meta }) => meta.deletedAt === undefined)
        .map(({ meta, body }) => ({ meta: checkedMeta({ meta, body }, meta.revision), body }));
    },
    async get(id) {
      const record = records.get(id);
      return record && record.meta.deletedAt === undefined
        ? { meta: checkedMeta(record, record.meta.revision), body: record.body }
        : null;
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      const incoming = incomingMeta(input);
      const previous = records.get(input.meta.id);
      checkRevision(previous?.meta ?? null, expectedRevision);
      const meta = { ...incoming, revision: (previous?.meta.revision ?? 0) + 1 };
      const missing = meta.assetIds.filter((id) => !assets.has(id));
      if (missing.length > 0) throw new ThemeAssetMissingError(missing);
      records.set(meta.id, {
        id: meta.id,
        meta,
        body: input.body,
        storedAt: bodyTime(meta.assetIds.map((id) => assets.get(id))),
      });
      collectPrevious(previous);
      return structuredClone(meta);
    },
    async delete(id, { expectedRevision } = {}) {
      allowWrite(id);
      const previous = records.get(id);
      if (!previous || previous.meta.deletedAt !== undefined) throw new ThemeNotFoundError(id);
      checkRevision(previous.meta, expectedRevision);
      records.set(id, { ...previous, meta: { ...previous.meta, deletedAt: Date.now() }, body: '' });
      if (defaultId === id) defaultId = null;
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
      assets.set(id, { id, file, addedAt: assetTime(id, [...records.values()], assets.get(id)) });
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
        void transaction(db, ['themeBodies', 'themeAssets'], 'readwrite', async (tx) => {
          const assets: AssetEntry[] = await tx.objectStore('themeAssets').getAll();
          await collect(
            tx,
            assets.filter(({ addedAt }) => addedAt < Date.now() - DAY).map(({ id }) => id),
          );
        }).catch((cause: unknown) => {
          console.warn('This browser could not clear abandoned theme uploads.', cause);
        });
        return { themes: createIndexedDbThemeStore(unwrap(db)), themesUnavailableReason: null };
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'VersionError') reason = NEWER;
    else console.warn('IndexedDB could not open the theme library.', error);
  }
  return { themes: createMemoryThemeStore(), themesUnavailableReason: reason };
}
