import 'fake-indexeddb/auto';
import { unwrap, wrap } from 'idb';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { bootstrapLibrary } from '../charts/bootstrap';
import { legacyStorage } from '../test/legacy-storage';
import { StoreFullError } from './errors';
import { LIBRARY_DB, openStore } from './open-store';
import { createIndexedDbThemeStore, openThemeStore, THEMES_DB } from './open-theme-store';
import type { ThemeRecord } from './theme-types';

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

it('rolls back metadata, body and asset collection together when a write exhausts storage', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const asset = await themes.putAsset(new Blob(['font']));
  const input = savedTheme(asset);
  const meta = await themes.put(input);
  const original = IDBObjectStore.prototype.delete;
  const quota = new DOMException('Full', 'QuotaExceededError');
  vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'themeAssets') throw quota;
    return original.call(this, key);
  });
  const saving = themes.put({ ...input, body: '{}' }, { expectedRevision: meta.revision });
  await expect(saving).rejects.toBeInstanceOf(StoreFullError);
  await expect(saving).rejects.toHaveProperty('cause', quota);
  expect(await themes.get('saved')).toEqual({ meta, body: input.body });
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
    expect((await result?.store.list())?.length).toBe(1);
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
  await tx.objectStore('themeBodies').put({ id: 'saved', body: savedTheme(asset).body });
  await tx.done;
  await createIndexedDbThemeStore(unwrap(db)).delete('saved');
  expect(await themes.getAsset(asset)).toBeNull();
});
