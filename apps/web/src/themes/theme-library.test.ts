import 'fake-indexeddb/auto';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { BUILT_IN_IDS } from '@openstudio/core/theme/types';
import { expect, it, onTestFinished, vi } from 'vitest';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { defaultTheme, listThemes, setDefaultTheme } from './theme-library';

async function setup() {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  return { factory, store: themes, error, warn };
}

function custom(id: string, name: string): StudioTheme {
  return {
    format: 'openstudio-theme',
    version: 1,
    id,
    name,
    config: { colors: { categorical: ['#112233', '#445566', '#778899', '#aabbcc'] } },
    fonts: [],
    footer: { attribution: true },
  };
}

async function save(
  store: Awaited<ReturnType<typeof setup>>['store'],
  theme: StudioTheme,
  body = JSON.stringify(theme),
) {
  await store.put({
    meta: {
      id: theme.id,
      name: theme.name,
      revision: 0,
      updatedAt: 100,
      status: 'ok',
      assetIds: [],
      editable: true,
    },
    body,
  });
}

it('lists built-ins in their fixed order then stored themes by name with light swatches', async () => {
  const { store, error, warn } = await setup();
  const zulu = custom('zulu', 'Zulu');
  const alpha = custom('alpha', 'Alpha');
  await save(store, zulu);
  await save(store, alpha);
  const listing = await listThemes(store);
  expect(listing.failed).toBe(false);
  expect(listing.themes.map(({ id }) => id)).toEqual([...BUILT_IN_IDS, 'alpha', 'zulu']);
  expect(
    listing.themes
      .slice(0, 4)
      .map(({ builtIn, selectable, theme }) => ({ builtIn, selectable, theme })),
  ).toEqual(BUILT_IN_THEMES.map((theme) => ({ builtIn: true, selectable: true, theme })));
  expect(listing.themes.slice(4)).toEqual(
    [alpha, zulu].map((theme) => ({
      id: theme.id,
      name: theme.name,
      builtIn: false,
      selectable: true,
      theme,
      swatches: ['#112233', '#445566', '#778899'],
    })),
  );
  expect(error.mock.calls).toEqual([]);
  expect(warn.mock.calls).toEqual([]);
});

it('keeps damaged and future themes listed without making them selectable', async () => {
  const { store } = await setup();
  await save(store, custom('damaged-list', 'Damaged'), '{invalid');
  await save(store, custom('newer-list', 'Newer'), '{"version":2}');
  expect((await listThemes(store)).themes.slice(4)).toEqual([
    {
      id: 'damaged-list',
      name: 'Damaged',
      builtIn: false,
      selectable: false,
      swatches: [],
      theme: null,
    },
    {
      id: 'newer-list',
      name: 'Newer',
      builtIn: false,
      selectable: false,
      swatches: [],
      theme: null,
    },
  ]);
});

it('keeps built-ins and reports one error when storage cannot list themes', async () => {
  const { store, factory, error } = await setup();
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(THEMES_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  const listing = await listThemes(store);
  expect(listing.failed).toBe(true);
  expect(listing.themes.map(({ id }) => id)).toEqual(BUILT_IN_IDS);
  expect(error.mock.calls).toEqual([['This browser could not load themes.', expect.any(Error)]]);
});

it('resolves an unset default, stored default, built-in default and cleared default', async () => {
  const { store, error, warn } = await setup();
  const herald = custom('herald-default', 'Herald');
  expectClarity(await defaultTheme(store));
  await save(store, herald);
  await setDefaultTheme(store, herald.id);
  expect(await store.getDefaultId()).toBe(herald.id);
  expect(await defaultTheme(store)).toEqual(herald);
  await setDefaultTheme(store, 'wire');
  expect(await defaultTheme(store)).toEqual(BUILT_IN_THEMES[2]);
  await setDefaultTheme(store, null);
  expect(await store.getDefaultId()).toBeNull();
  expectClarity(await defaultTheme(store));
  expect(error.mock.calls).toEqual([]);
  expect(warn.mock.calls).toEqual([]);
});

it.each([
  'missing',
  'damaged',
  'newer',
] as const)('uses Clarity and warns only once for a %s default', async (kind) => {
  const { store, error, warn } = await setup();
  const id = `${kind}-default`;
  if (kind !== 'missing')
    await save(store, custom(id, kind), kind === 'damaged' ? '{}' : '{"version":2}');
  await setDefaultTheme(store, id);
  expectClarity(await defaultTheme(store));
  expectClarity(await defaultTheme(store));
  expect(warn.mock.calls).toEqual([
    [`The default theme “${id}” is missing or cannot be read. Using Clarity.`],
  ]);
  expect(error.mock.calls).toEqual([]);
});

it('uses Clarity and reports one error when the default setting cannot be read', async () => {
  const { store, factory, error, warn } = await setup();
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(THEMES_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  expectClarity(await defaultTheme(store));
  expect(error.mock.calls).toEqual([
    ['This browser could not load its default theme.', expect.any(Error)],
  ]);
  expect(warn.mock.calls).toEqual([]);
});

function expectClarity(theme: StudioTheme) {
  expect(theme).toEqual(BUILT_IN_THEMES[0]);
  expect(theme).toHaveProperty('id', 'clarity');
}
