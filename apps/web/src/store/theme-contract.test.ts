/** Runs the theme contract over IndexedDB and checks browser-only recovery and upload timing. */

import 'fake-indexeddb/auto';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { describeThemeStore } from '@openstudio/library/test/describe-theme-store';
import type { ThemeRecord } from '@openstudio/library/theme-types';
import { unwrap, wrap } from 'idb';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { bootstrapLibrary } from '../charts/bootstrap';
import { legacyStorage } from '../test/legacy-storage';
import { seedRawThemes } from '../test/storage';
import { LIBRARY_DB, openStore } from './open-store';
import { createIndexedDbThemeStore, openThemeStore, THEMES_DB } from './open-theme-store';

function record(id = 'herald', assetIds: string[] = []): ThemeRecord {
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id,
    name: id,
    config: {},
    footer: { attribution: true },
    fonts: assetIds.map((assetId) => ({
      family: 'Herald Sans',
      weight: '400',
      style: 'normal',
      assetId,
    })),
  };
  return {
    meta: { id, name: id, revision: 0, updatedAt: 100, status: 'ok', assetIds, editable: true },
    body: JSON.stringify(theme),
  };
}

async function indexedThemes() {
  const factory = new IDBFactory();
  await openThemeStore(factory);
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('The theme database did not open.');
  onTestFinished(() => db.close());
  return createIndexedDbThemeStore(unwrap(db));
}

describe('IndexedDB themes', () => {
  describeThemeStore({ describe, it, expect }, indexedThemes);
});

describe.each([
  ['memory', createMemoryThemeStore],
  ['IndexedDB', indexedThemes],
] as const)('%s upload timing', (_name, createStore) => {
  it.each([
    'save',
    'delete',
  ] as const)('keeps a deduplicated draft upload when another theme drops it by %s', async (action) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(100);
    onTestFinished(() => clock.mockRestore());
    const store = await createStore();
    const file = new Blob(['shared draft font']);
    const asset = await store.putAsset(file);
    await store.put(record('a', [asset]));
    expect(await store.putAsset(file)).toBe(asset);
    if (action === 'save') await store.put(record('a'));
    else await store.delete('a');
    expect(await (await store.getAsset(asset))?.text()).toBe('shared draft font');
    await store.put(record('b', [asset]));
    expect(await (await store.getAsset(asset))?.text()).toBe('shared draft font');
    await store.put(record('b'));
    expect(await store.getAsset(asset)).toBeNull();
  });
});

it('lists already-stored invalid JSON and invalid themes as damaged and future versions as newer', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const bodies = ['{broken', JSON.stringify({ version: 1 }), JSON.stringify({ version: 2 })];
  const records = bodies.map((body, index) => ({ ...record(`bad-${index}`), body }));
  await seedRawThemes(records, factory);
  expect(await themes.list()).toEqual(
    records.map(({ meta, body }, index) => ({
      meta: { ...meta, status: index === 2 ? 'newer' : 'damaged' },
      body,
    })),
  );
  for (const { meta, body } of records) {
    expect(await themes.get(meta.id)).toEqual({
      meta: { ...meta, status: meta.id === 'bad-2' ? 'newer' : 'damaged' },
      body,
    });
  }
});

const UNAVAILABLE = 'This browser is not keeping themes. Export themes to save them.';

const DAY = 24 * 60 * 60 * 1000;

function savedTheme(assetId: string): ThemeRecord {
  return {
    meta: {
      id: 'saved',
      name: 'Saved',
      revision: 0,
      updatedAt: 0,
      status: 'ok',
      assetIds: [assetId],
      editable: true,
    },
    body: JSON.stringify({
      format: 'openstudio-theme',
      version: 1,
      id: 'saved',
      name: 'Saved',
      config: {},
      fonts: [{ family: 'Herald Sans', weight: '400', style: 'normal', assetId }],
      footer: { attribution: true },
    }),
  };
}

describe('indexeddb theme store startup and failure recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('creates a separate version-one theme database with all four stores and leaves charts at version one', async () => {
    const factory = new IDBFactory();
    const opened = await openThemeStore(factory);
    expect(opened.themes.kind).toBe('indexeddb');
    expect(opened.themesUnavailableReason).toBeNull();
    await openStore(factory);
    for (const [name, stores] of [
      [THEMES_DB, ['settings', 'themeAssets', 'themeBodies', 'themes']],
      [LIBRARY_DB, ['bodies', 'meta']],
    ] as const) {
      const db = await wrap(factory.open(name));
      if (!db) throw new Error('The database did not open.');
      try {
        expect(db.version).toBe(1);
        expect(Array.from(db.objectStoreNames)).toEqual(stores);
      } finally {
        db.close();
      }
    }
  });

  it('keeps a newer theme database intact and supplies its specific fallback reason', async () => {
    const factory = new IDBFactory();
    const newer = await wrap(factory.open(THEMES_DB, 2));
    newer?.close();
    const opened = await openThemeStore(factory);
    expect(opened.themes.kind).toBe('memory');
    expect(opened.themesUnavailableReason).toBe(
      'This browser holds themes from a newer version of OpenStudio. Reload to use them.',
    );
    const probe = await wrap(factory.open(THEMES_DB));
    expect(probe?.version).toBe(2);
    probe?.close();
  });

  it('keeps the original cause when opening throws and returns a usable memory store', async () => {
    const factory = new IDBFactory();
    const denied = new DOMException('Denied', 'SecurityError');
    vi.spyOn(factory, 'open').mockImplementation(() => {
      throw denied;
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { themes, themesUnavailableReason } = await openThemeStore(factory);
    expect(themes.kind).toBe('memory');
    expect(themesUnavailableReason).toBe(UNAVAILABLE);
    await themes.setDefaultId('wire');
    expect(await themes.getDefaultId()).toBe('wire');
    expect(warn.mock.calls).toEqual([['IndexedDB could not open the theme library.', denied]]);
  });

  it('sweeps only unreferenced uploads older than 24 hours at open', async () => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const old = await themes.putAsset(new Blob(['old']));
    const recent = await themes.putAsset(new Blob(['recent']));
    const boundary = await themes.putAsset(new Blob(['boundary']));
    const referenced = await themes.putAsset(new Blob(['referenced']));
    await themes.put(savedTheme(referenced));
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    onTestFinished(() => db.close());
    vi.spyOn(Date, 'now').mockReturnValue(2 * DAY);
    const tx = db.transaction('themeAssets', 'readwrite');
    for (const [id, addedAt] of [
      [old, DAY - 1],
      [referenced, 0],
      [boundary, DAY],
      [recent, DAY + 1],
    ] as const) {
      const entry: { id: string; file: Blob; addedAt: number } = await tx.store.get(id);
      await tx.store.put({ ...entry, addedAt });
    }
    await tx.done;
    const reopened = await openThemeStore(factory);
    expect(reopened.themesUnavailableReason).toBeNull();
    expect(await reopened.themes.getAsset(old)).toBeNull();
    for (const [id, content] of [
      [referenced, 'referenced'],
      [boundary, 'boundary'],
      [recent, 'recent'],
    ])
      expect(await (await reopened.themes.getAsset(id))?.text()).toBe(content);
  });

  it.each([
    'put',
    'delete',
  ] as const)('rolls back metadata, body, default and asset collection together when %s exhausts storage', async (method) => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const asset = await themes.putAsset(new Blob(['font']));
    const input = savedTheme(asset);
    const meta = await themes.put(input);
    await themes.setDefaultId('saved');
    const original = IDBObjectStore.prototype.delete;
    const quota = new DOMException('Full', 'QuotaExceededError');
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (
      this: IDBObjectStore,
      key,
    ) {
      if (this.name === 'themeAssets') throw quota;
      return original.call(this, key);
    });
    const saving =
      method === 'put'
        ? themes.put(
            { ...input, body: JSON.stringify({ ...JSON.parse(input.body), fonts: [] }) },
            { expectedRevision: meta.revision },
          )
        : themes.delete('saved', { expectedRevision: meta.revision });
    await expect(saving).rejects.toBeInstanceOf(StoreFullError);
    await expect(saving).rejects.toHaveProperty('cause', quota);
    expect(await themes.get('saved')).toEqual({ meta, body: input.body });
    expect(await themes.getDefaultId()).toBe('saved');
    expect(await (await themes.getAsset(asset))?.text()).toBe('font');
  });

  it('opens both stores concurrently, falls back at five seconds and closes late theme connections', async () => {
    const factory = new IDBFactory();
    const blockers = await Promise.all([
      wrap(factory.open(LIBRARY_DB, 1)),
      wrap(factory.open(THEMES_DB, 1)),
    ]);
    onTestFinished(() => {
      for (const db of blockers) db?.close();
    });
    const deletions = [LIBRARY_DB, THEMES_DB].map((name) => factory.deleteDatabase(name));
    const deleted = Promise.all(deletions.map((request) => wrap(request)));
    await Promise.all(
      deletions.map(
        (request) =>
          new Promise<void>((resolve) => request.addEventListener('blocked', () => resolve())),
      ),
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let result: Awaited<ReturnType<typeof bootstrapLibrary>> | undefined;
    const opening = bootstrapLibrary({
      openStore: () => openStore(factory),
      openThemeStore: () => openThemeStore(factory),
      storage: legacyStorage(),
    }).then((value) => {
      result = value;
    });
    try {
      await vi.advanceTimersByTimeAsync(4_999);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(result?.store.kind).toBe('memory');
      expect(result?.themes.kind).toBe('memory');
      expect(result?.themesUnavailableReason).toBe(UNAVAILABLE);
      expect(await result?.store.list()).toMatchObject([{ id: 'revenue-sample', status: 'ok' }]);
    } finally {
      for (const db of blockers) db?.close();
      await deleted;
      await opening;
    }
    const probe = factory.deleteDatabase(THEMES_DB);
    expect(
      await new Promise<string>((resolve) => {
        probe.addEventListener('success', () => resolve('deleted'));
        probe.addEventListener('blocked', () => resolve('blocked'));
        probe.addEventListener('error', () => resolve('failed'));
      }),
    ).toBe('deleted');
  });

  it('uses the previous body rather than stale metadata to find dropped assets', async () => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const asset = await themes.putAsset(new Blob(['font']));
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    onTestFinished(() => db.close());
    const tx = db.transaction(['themes', 'themeBodies'], 'readwrite');
    await tx.objectStore('themes').put({
      id: 'saved',
      name: 'Saved',
      revision: 1,
      updatedAt: 0,
      status: 'ok',
      assetIds: [],
      editable: true,
    });
    await tx
      .objectStore('themeBodies')
      .put({ id: 'saved', body: savedTheme(asset).body, storedAt: Date.now() });
    await tx.done;
    await createIndexedDbThemeStore(unwrap(db)).delete('saved');
    expect(await themes.getAsset(asset)).toBeNull();
  });

  it('keeps IndexedDB available and warns once when the abandoned-upload sweep fails', async () => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const asset = await themes.putAsset(new Blob(['abandoned']));
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    onTestFinished(() => db.close());
    const entry: { id: string; file: Blob; addedAt: number } = await db.get('themeAssets', asset);
    await db.put('themeAssets', { ...entry, addedAt: Date.now() - DAY - 1 });
    const quota = new DOMException('Full during maintenance', 'QuotaExceededError');
    const original = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (
      this: IDBObjectStore,
      key,
    ) {
      if (this.name === 'themeAssets') throw quota;
      return original.call(this, key);
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reopened = await openThemeStore(factory);
    expect(reopened.themes.kind).toBe('indexeddb');
    expect(reopened.themesUnavailableReason).toBeNull();
    await expect
      .poll(() => warn.mock.calls)
      .toEqual([
        ['This browser could not clear abandoned theme uploads.', expect.any(StoreFullError)],
      ]);
    expect(warn.mock.calls[0][1]).toHaveProperty('cause', quota);
    expect(await (await reopened.themes.getAsset(asset))?.text()).toBe('abandoned');
    await reopened.themes.setDefaultId('wire');
    expect(await reopened.themes.getDefaultId()).toBe('wire');
  });

  it('derives readable metadata ids and names from stored bodies even when old metadata disagrees', async () => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    onTestFinished(() => db.close());
    const input = savedTheme('font');
    const tx = db.transaction(['themes', 'themeBodies'], 'readwrite');
    await tx
      .objectStore('themes')
      .put({ ...input.meta, id: 'old-id', name: 'Old name', revision: 1 });
    await tx
      .objectStore('themeBodies')
      .put({ id: 'old-id', body: input.body, storedAt: Date.now() });
    await tx.done;
    const expected = { ...input.meta, revision: 1 };
    expect(await themes.get('old-id')).toEqual({ meta: expected, body: input.body });
    expect(await themes.list()).toEqual([{ meta: expected, body: input.body }]);
  });

  it('returns the persistent store while its maintenance transaction is still blocked', async () => {
    const factory = new IDBFactory();
    await openThemeStore(factory);
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    const tx = db.transaction('themeAssets', 'readwrite');
    let released = false;
    const deadline = performance.now() + 5_000;
    const holding = (async () => {
      while (!released && performance.now() < deadline) await tx.store.count();
      await tx.done;
    })();
    onTestFinished(async () => {
      released = true;
      await holding;
      db.close();
    });
    let opened: Awaited<ReturnType<typeof openThemeStore>> | undefined;
    const opening = openThemeStore(factory).then((result) => {
      opened = result;
    });
    // This later open completes after the opener's connection, while maintenance is still held.
    const probe = await wrap(factory.open(THEMES_DB));
    probe?.close();
    try {
      expect(opened?.themes.kind).toBe('indexeddb');
      expect(opened?.themesUnavailableReason).toBeNull();
    } finally {
      released = true;
      await holding;
      await opening;
    }
  });

  it.each([
    'closed',
    'aborted',
  ] as const)('maps %s database operations to StoreUnavailableError', async (failure) => {
    const factory = new IDBFactory();
    await openThemeStore(factory);
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    onTestFinished(() => db.close());
    const store = createIndexedDbThemeStore(unwrap(db));
    const id = await store.putAsset(new Blob(['font']));
    const input = savedTheme(id);
    await store.put(input);
    if (failure === 'closed') db.close();
    else {
      const transaction = IDBDatabase.prototype.transaction;
      vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (
        this: IDBDatabase,
        names,
        mode,
        options,
      ) {
        const tx = transaction.call(this, names, mode, options);
        queueMicrotask(() => tx.abort());
        return tx;
      });
    }
    for (const operation of [
      () => store.list(),
      () => store.get('saved'),
      () => store.put(input),
      () => store.delete('saved'),
      () => store.getDefaultId(),
      () => store.setDefaultId('saved'),
      () => store.putAsset(new Blob(['next'])),
      () => store.getAsset(id),
    ])
      await expect(operation()).rejects.toBeInstanceOf(StoreUnavailableError);
  });

  it.each([
    'put',
    'delete',
    'setDefaultId',
    'putAsset',
  ] as const)('maps quota failures in %s to StoreFullError without changing the default or theme', async (method) => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const id = await themes.putAsset(new Blob(['font']));
    const input = savedTheme(id);
    const meta = await themes.put(input);
    await themes.setDefaultId('saved');
    const quota = new DOMException('Full', 'QuotaExceededError');
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw quota;
    });
    const operations = {
      put: () => themes.put(input),
      delete: () => themes.delete('saved'),
      setDefaultId: () => themes.setDefaultId(null),
      putAsset: () => themes.putAsset(new Blob(['new font'])),
    };
    const writing = operations[method]();
    await expect(writing).rejects.toBeInstanceOf(StoreFullError);
    await expect(writing).rejects.toHaveProperty('cause', quota);
    expect(await themes.get('saved')).toEqual({ meta, body: input.body });
    expect(await themes.getDefaultId()).toBe('saved');
  });

  it('keeps metadata without a body readable as damaged and deletable', async () => {
    const factory = new IDBFactory();
    const { themes } = await openThemeStore(factory);
    const db = await wrap(factory.open(THEMES_DB));
    if (!db) throw new Error('The theme database did not open.');
    onTestFinished(() => db.close());
    const meta = { ...savedTheme('missing').meta, revision: 3 };
    await db.put('themes', meta);
    const damaged = { meta: { ...meta, status: 'damaged', assetIds: [] }, body: '' };
    expect(await themes.list()).toEqual([damaged]);
    expect(await themes.get(meta.id)).toEqual(damaged);
    await themes.delete(meta.id, { expectedRevision: 3 });
    expect(await themes.list()).toEqual([]);
    expect(await themes.get(meta.id)).toBeNull();
  });
});
