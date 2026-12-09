/** Runs the theme contract over IndexedDB and checks browser-only recovery and upload timing. */

import 'fake-indexeddb/auto';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { describeThemeStore } from '@openstudio/library/test/describe-theme-store';
import type { ThemeRecord } from '@openstudio/library/theme-types';
import { unwrap, wrap } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { seedRawThemes } from '../test/storage';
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
