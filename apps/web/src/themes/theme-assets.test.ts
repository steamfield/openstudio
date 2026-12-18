import 'fake-indexeddb/auto';
import { newProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { expect, it, onTestFinished, vi } from 'vitest';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { fontBytes as bytes } from './theme-font.test-support';
import { chartsByTheme, saveTheme, themeAssets } from './theme-library';

const other = new Uint8Array(bytes);
other[other.length - 1] ^= 1;
async function add(store: ThemeStore, id: string, data: Uint8Array, time: number) {
  const assetId = await store.putAsset(new Blob([new Uint8Array(data)]));
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id,
    name: id,
    config: { fonts: { family: '"Herald Sans", sans-serif' } },
    fonts: [
      { family: 'Herald Sans', weight: '400', style: 'normal', assetId },
      { family: 'Herald Sans', weight: '700', style: 'italic', assetId },
    ],
    footer: { attribution: true },
  };
  vi.spyOn(Date, 'now').mockReturnValue(time);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  await saveTheme(store, theme, null);
  return theme;
}
const fonts = (data: Uint8Array) => [
  { family: 'Herald Sans', weight: '400', style: 'normal', bytes: data },
  { family: 'Herald Sans', weight: '700', style: 'italic', bytes: data },
];
// These snapshots deliberately have no theme reference, as on an imported plain spec.
const line = chartProject('line', { refine: 0 }).spec;
const project = () =>
  newProject({ ...line, theme: { fonts: { family: '"Herald Sans", Inter, sans-serif' } } });
it('resolves every face from the snapshot without a theme ref, preferring the latest stored theme', async () => {
  const store = createMemoryThemeStore();
  await add(store, 'old', bytes, 100);
  await add(store, 'latest', other, 200);
  expect(await themeAssets(store, project())).toEqual({ fonts: fonts(other), missingFamilies: [] });
});
it('prefers a referenced theme over a newer one without mixing faces', async () => {
  const store = createMemoryThemeStore();
  await add(store, 'preferred', bytes, 100);
  await add(store, 'latest', other, 200);
  const chart = { ...project(), theme: { ref: { id: 'preferred', name: 'Preferred' } } };
  expect(await themeAssets(store, chart)).toEqual({ fonts: fonts(bytes), missingFamilies: [] });
});
async function savedHeadline(family: string) {
  const store = createMemoryThemeStore();
  const assetId = await store.putAsset(new Blob([new Uint8Array(bytes)]));
  await saveTheme(
    store,
    {
      format: 'openstudio-theme',
      version: 1,
      id: 'old-upload',
      name: 'Old upload',
      config: { fonts: { family: `"${family}", sans-serif` } },
      fonts: [{ family, weight: '700', style: 'normal', assetId }],
      footer: { attribution: true },
    },
    null,
  );
  return store;
}
it('keeps a saved face that uses the unbundled name Schibsted Grotesk', async () => {
  const family = 'Schibsted Grotesk';
  const store = await savedHeadline(family);
  const chart = newProject({ ...line, theme: { fonts: { family: '"Schibsted Grotesk", Inter' } } });
  expect(await themeAssets(store, chart)).toEqual({
    fonts: [{ family, weight: '700', style: 'normal', bytes }],
    missingFamilies: [],
  });
});
it('keeps Clarity’s headline even when a saved theme supplies the same family', async () => {
  const store = await savedHeadline('Schibsted Grotesk Variable');
  const clarity = newProject({ ...line, theme: BUILT_IN_THEMES[0].config });
  expect(await themeAssets(store, clarity)).toEqual({ fonts: [], missingFamilies: [] });
});
it('lists only unresolved first families and ignores bundled fonts and mono', async () => {
  const store = createMemoryThemeStore();
  expect(
    await themeAssets(store, newProject({ ...line, theme: BUILT_IN_THEMES[0].config })),
  ).toEqual({ fonts: [], missingFamilies: [] });
  const chart = newProject({
    ...line,
    theme: {
      fonts: { family: '"Gone Sans", Inter, sans-serif', mono: 'Missing Mono' },
      chrome: {
        title: { fontFamily: 'Georgia, serif' },
        source: { fontFamily: '"Gone Sans", serif' },
      },
    },
  });
  expect(await themeAssets(store, chart)).toEqual({
    fonts: [],
    missingFamilies: ['Gone Sans', 'Georgia'],
  });
});
it('reports a family with missing assets as unavailable', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const theme = await add(themes, 'herald', bytes, 100);
  const { wrap } = await import('idb');
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('No database');
  await db.delete('themeAssets', theme.fonts[0].assetId);
  db.close();
  expect(await themeAssets(themes, project())).toEqual({
    fonts: [],
    missingFamilies: ['Herald Sans'],
  });
});
it('returns no fonts and one contextual error when listing fails', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(THEMES_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => error.mockRestore());
  expect(await themeAssets(themes, project())).toEqual({
    fonts: [],
    missingFamilies: ['Herald Sans'],
  });
  expect(error.mock.calls).toEqual([
    ['This browser could not load theme fonts.', expect.any(Error)],
  ]);
});
it('counts only live readable charts that name a theme', () => {
  expect(
    chartsByTheme([
      { themeId: 'herald', status: 'ok' },
      { themeId: 'herald', status: 'ok' },
      { themeId: 'herald', status: 'ok', deletedAt: 1 },
      { themeId: 'herald', status: 'damaged' },
      { themeId: 'herald', status: 'newer' },
      { status: 'ok' },
    ]),
  ).toEqual(new Map([['herald', 2]]));
});
