import 'fake-indexeddb/auto';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { BUILT_IN_IDS } from '@openstudio/core/theme/types';
import { unwrap, wrap } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { seedRawThemes } from '../test/storage';
import {
  createIndexedDbThemeStore,
  createMemoryThemeStore,
  openThemeStore,
  THEMES_DB,
} from './open-theme-store';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from './theme-errors';
import type { ThemeRecord } from './theme-types';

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

describe.each([
  ['memory', createMemoryThemeStore],
  ['IndexedDB', indexedThemes],
] as const)('%s themes', (_name, createStore) => {
  it('reads and lists a new theme at revision one and advances an accepted edit', async () => {
    const store = await createStore();
    const input = record();
    expect(await store.get(input.meta.id)).toBeNull();
    const meta = await store.put(input, { expectedRevision: null });
    expect(meta).toEqual({ ...input.meta, revision: 1 });
    expect(await store.get(meta.id)).toEqual({ meta, body: input.body });
    expect(await store.list()).toEqual([{ meta, body: input.body }]);
    expect(await store.put(input, { expectedRevision: 1 })).toEqual({ ...meta, revision: 2 });
  });

  it('rejects stale puts and deletes with the current metadata without changing the record', async () => {
    const store = await createStore();
    const input = record();
    const current = await store.put(input);
    for (const write of [
      () => store.put(record('herald'), { expectedRevision: 0 }),
      () => store.put(record('herald'), { expectedRevision: null }),
      () => store.delete('herald', { expectedRevision: 0 }),
    ]) {
      const result = write();
      await expect(result).rejects.toBeInstanceOf(StaleThemeError);
      await expect(result).rejects.toMatchObject({ current });
    }
    expect(await store.get('herald')).toEqual({ meta: current, body: input.body });
    await store.delete('herald', { expectedRevision: 1 });
    expect(await store.get('herald')).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  it('reports missing deletes and puts expecting an existing revision', async () => {
    const store = await createStore();
    await expect(store.delete('missing')).rejects.toBeInstanceOf(ThemeNotFoundError);
    const write = store.put(record(), { expectedRevision: 1 });
    await expect(write).rejects.toBeInstanceOf(StaleThemeError);
    await expect(write).rejects.toMatchObject({ current: null });
    expect(await store.list()).toEqual([]);
  });

  it.each(BUILT_IN_IDS)('refuses writes and deletes of reserved id %s', async (id) => {
    const store = await createStore();
    const saving = store.put(record(id));
    await expect(saving).rejects.toBeInstanceOf(ThemeNotAllowedError);
    await expect(saving).rejects.toHaveProperty(
      'message',
      'Built-in themes cannot be changed. Duplicate this one to edit it.',
    );
    await expect(store.delete(id)).rejects.toBeInstanceOf(ThemeNotAllowedError);
    expect(await store.list()).toEqual([]);
  });

  it('addresses assets by hex SHA-256 of their bytes and reads their exact content', async () => {
    const store = await createStore();
    const bytes = new Blob(['abc']);
    const id = await store.putAsset(bytes);
    expect(id).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await store.putAsset(new Blob(['abc']))).toBe(id);
    expect(await store.putAsset(new Blob(['abcd']))).not.toBe(id);
    expect(await (await store.getAsset(id))?.text()).toBe('abc');
    expect(await store.getAsset('missing')).toBeNull();
  });

  it('keeps pending uploads and collects only references dropped by the changed theme', async () => {
    const store = await createStore();
    const pending = await store.putAsset(new Blob(['pending']));
    const shared = await store.putAsset(new Blob(['shared']));
    await store.put(record('unrelated'));
    expect(await (await store.getAsset(pending))?.text()).toBe('pending');
    await store.put(record('a', [shared]));
    await store.put(record('b', [shared]));
    await store.delete('a');
    expect(await (await store.getAsset(pending))?.text()).toBe('pending');
    expect(await (await store.getAsset(shared))?.text()).toBe('shared');
    await store.put(record('b'));
    expect(await store.getAsset(shared)).toBeNull();
    await store.put(record('a', [pending]));
    await store.delete('a');
    expect(await store.getAsset(pending)).toBeNull();
  });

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

  it('retains a revision floor across deletion and recreation of the same id', async () => {
    const store = await createStore();
    const input = record();
    const original = await store.put(input);
    await store.delete(original.id);
    expect(await store.get(original.id)).toBeNull();
    expect(await store.list()).toEqual([]);
    await expect(store.delete(original.id)).rejects.toBeInstanceOf(ThemeNotFoundError);
    const deletedWrite = store.put(input, { expectedRevision: original.revision });
    await expect(deletedWrite).rejects.toBeInstanceOf(StaleThemeError);
    await expect(deletedWrite).rejects.toMatchObject({ current: null });
    const recreated = await store.put(input, { expectedRevision: null });
    const stale = store.put(input, { expectedRevision: original.revision });
    await expect(stale).rejects.toBeInstanceOf(StaleThemeError);
    await expect(stale).rejects.toMatchObject({ current: recreated });
    expect(recreated.revision).toBe(original.revision + 1);
    expect(await store.get(original.id)).toEqual({ meta: recreated, body: input.body });
  });

  it('derives readable metadata names from the body on put, get and list', async () => {
    const store = await createStore();
    const input = record();
    input.meta.name = 'Outdated metadata';
    const meta = await store.put(input);
    expect(meta).toEqual({ ...record().meta, revision: 1 });
    expect(await store.get(meta.id)).toEqual({ meta, body: input.body });
    expect(await store.list()).toEqual([{ meta, body: input.body }]);
  });

  it('refuses a write whose metadata id differs from its readable body id', async () => {
    const store = await createStore();
    const input = record();
    input.meta.id = 'other-id';
    await expect(store.put(input)).rejects.toBeInstanceOf(ThemeFormatError);
    expect(await store.get('other-id')).toBeNull();
    expect(await store.get('herald')).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  it('keeps stored metadata intact when a caller edits a stale-write error', async () => {
    const store = await createStore();
    const input = record();
    const meta = await store.put(input);
    const stale: unknown = await store
      .put(input, { expectedRevision: 0 })
      .catch((error: unknown) => error);
    expect(stale).toBeInstanceOf(StaleThemeError);
    if (!(stale instanceof StaleThemeError) || !stale.current)
      throw new Error('Expected the stored metadata in the stale-write error.');
    stale.current.name = 'Changed through the error';
    stale.current.assetIds.push('changed-through-the-error');
    expect(await store.get(meta.id)).toEqual({ meta, body: input.body });
  });

  it('stores and clears the default id independently of themes', async () => {
    const store = await createStore();
    expect(await store.getDefaultId()).toBeNull();
    await store.setDefaultId('broadsheet');
    expect(await store.getDefaultId()).toBe('broadsheet');
    await store.setDefaultId(null);
    expect(await store.getDefaultId()).toBeNull();
  });

  it.each([
    '{broken',
    JSON.stringify({ version: 1 }),
    JSON.stringify({ version: 2 }),
  ])('refuses invalid body %s without storing a record', async (body) => {
    const store = await createStore();
    await expect(store.put({ ...record(), body })).rejects.toBeInstanceOf(ThemeFormatError);
    expect(await store.get('herald')).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  it('refuses missing font assets without changing the record or collecting stored assets', async () => {
    const store = await createStore();
    const stored = await store.putAsset(new Blob(['stored font']));
    const input = record('herald', [stored]);
    const meta = await store.put(input);
    const saving = store.put(record('herald', ['missing-a', stored, 'missing-b']), {
      expectedRevision: meta.revision,
    });
    await expect(saving).rejects.toBeInstanceOf(ThemeAssetMissingError);
    await expect(saving).rejects.toMatchObject({
      name: 'ThemeAssetMissingError',
      assetIds: ['missing-a', 'missing-b'],
      message: 'This theme uses a font file that is no longer stored. Upload the font again.',
    });
    expect(await store.get('herald')).toEqual({ meta, body: input.body });
    expect(await (await store.getAsset(stored))?.text()).toBe('stored font');
    await expect(store.put(record('new', ['missing-a']))).rejects.toMatchObject({
      name: 'ThemeAssetMissingError',
      assetIds: ['missing-a'],
    });
    expect(await store.get('new')).toBeNull();
  });

  it('clears a deleted default while keeping another theme’s default', async () => {
    const store = await createStore();
    await store.put(record('a'));
    await store.put(record('b'));
    await store.setDefaultId('a');
    await store.delete('b');
    expect(await store.getDefaultId()).toBe('a');
    await store.delete('a');
    expect(await store.getDefaultId()).toBeNull();
  });

  it('isolates stored metadata from mutations of inputs and returned values', async () => {
    const store = await createStore();
    const input = record();
    const write = store.put(input);
    input.meta.name = 'Changed';
    input.meta.assetIds.push('changed');
    input.body = '{}';
    const meta = await write;
    meta.name = 'Changed again';
    (await store.list())[0].meta.assetIds.push('also changed');
    expect(await store.get('herald')).toEqual({
      meta: { ...record().meta, revision: 1 },
      body: record().body,
    });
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
