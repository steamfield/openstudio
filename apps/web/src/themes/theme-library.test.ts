import 'fake-indexeddb/auto';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { BUILT_IN_IDS } from '@openstudio/core/theme/types';
import { wrap } from 'idb';
import { expect, it, onTestFinished, vi } from 'vitest';
import { withFolderTheme } from '../store/folder-theme-store';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { seedRawThemes } from '../test/storage';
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

async function save(store: Awaited<ReturnType<typeof setup>>['store'], theme: StudioTheme) {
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
    body: JSON.stringify(theme),
  });
}

async function seed(factory: IDBFactory, theme: StudioTheme, body: string) {
  await seedRawThemes(
    [
      {
        meta: {
          id: theme.id,
          name: theme.name,
          revision: 1,
          updatedAt: 100,
          status: 'ok',
          assetIds: [],
          editable: true,
        },
        body,
      },
    ],
    factory,
  );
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
      .slice(0, BUILT_IN_IDS.length)
      .map(({ builtIn, selectable, unreadable, theme }) => ({
        builtIn,
        selectable,
        unreadable,
        theme,
      })),
  ).toEqual(
    BUILT_IN_THEMES.map((theme) => ({ builtIn: true, selectable: true, unreadable: null, theme })),
  );
  expect(listing.themes.slice(BUILT_IN_IDS.length)).toEqual(
    [alpha, zulu].map((theme) => ({
      id: theme.id,
      name: theme.name,
      builtIn: false,
      selectable: true,
      unreadable: null,
      theme,
      swatches: ['#112233', '#445566', '#778899', '#aabbcc'],
    })),
  );
  expect(error.mock.calls).toEqual([]);
  expect(warn.mock.calls).toEqual([]);
});

it.each(['damaged', 'newer'] as const)(
  'lists a %s theme with its unreadable status',
  async (status) => {
    const { store, factory, warn, error } = await setup();
    const theme = custom(`${status}-list`, status);
    await seed(factory, theme, status === 'damaged' ? '{invalid' : '{"version":2}');
    const first = await listThemes(store);
    expect(await listThemes(store)).toEqual(first);
    expect(first.themes.slice(BUILT_IN_IDS.length)).toEqual([
      {
        id: theme.id,
        name: theme.name,
        builtIn: false,
        selectable: false,
        unreadable: status,
        swatches: [],
        theme: null,
      },
    ]);
    expect(warn.mock.calls).toEqual([
      [
        status === 'damaged'
          ? `The theme “${theme.id}” is damaged.`
          : `The theme “${theme.id}” was saved by a newer version of OpenStudio.`,
      ],
    ]);
    expect(error.mock.calls).toEqual([]);
  },
);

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
  expect(await defaultTheme(store)).toBeNull();
  await save(store, herald);
  await setDefaultTheme(store, herald.id);
  expect(await store.getDefaultId()).toBe(herald.id);
  const { id, name, config, footer } = herald;
  expect(await defaultTheme(store)).toEqual({ id, name, config, footer });
  for (const theme of BUILT_IN_THEMES) {
    await setDefaultTheme(store, theme.id);
    expect(await defaultTheme(store)).toEqual(theme);
  }
  await setDefaultTheme(store, null);
  expect(await store.getDefaultId()).toBeNull();
  expect(await defaultTheme(store)).toBeNull();
  expect(await defaultTheme(store)).toBeNull();
  expect(error.mock.calls).toEqual([]);
  expect(warn.mock.calls).toEqual([]);
});

it.each(['missing', 'damaged', 'newer'] as const)(
  'returns null and warns only once for a %s default',
  async (kind) => {
    const { store, factory, error, warn } = await setup();
    const id = `${kind}-default`;
    if (kind !== 'missing')
      await seed(factory, custom(id, kind), kind === 'damaged' ? '{}' : '{"version":2}');
    await setDefaultTheme(store, id);
    expect(await defaultTheme(store)).toBeNull();
    expect(await defaultTheme(store)).toBeNull();
    expect(warn.mock.calls).toEqual([
      [`The default theme “${id}” is missing or cannot be read. Using no default theme.`],
    ]);
    expect(error.mock.calls).toEqual([]);
  },
);

it('returns null and reports one error when the default setting cannot be read', async () => {
  const { store, factory, error, warn } = await setup();
  await new Promise<void>((resolve, reject) => {
    const request = factory.deleteDatabase(THEMES_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  expect(await defaultTheme(store)).toBeNull();
  expect(await defaultTheme(store)).toBeNull();
  expect(error.mock.calls).toEqual([
    ['This browser could not load its default theme.', expect.any(Error)],
  ]);
  expect(warn.mock.calls).toEqual([]);
});

it('warns separately for a damaged listing and its default fallback', async () => {
  const { store, factory, warn, error } = await setup();
  const id = 'damaged-default-after-list';
  await seed(factory, custom(id, 'Damaged default'), '{}');
  await setDefaultTheme(store, id);
  await listThemes(store);
  expect(await defaultTheme(store)).toBeNull();
  expect(await defaultTheme(store)).toBeNull();
  expect(warn.mock.calls).toEqual([
    [`The theme “${id}” is damaged.`],
    [`The default theme “${id}” is missing or cannot be read. Using no default theme.`],
  ]);
  expect(error.mock.calls).toEqual([]);
});

it('lists a consistent snapshot when a theme is deleted during listing', async () => {
  const { store, factory, warn, error } = await setup();
  await save(store, custom('vanishing', 'Vanishing'));
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('The theme database did not open.');
  onTestFinished(() => db.close());
  const deleted = Promise.withResolvers<void>();
  const original = IDBObjectStore.prototype.getAll;
  vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    query,
    count,
  ) {
    const request = original.call(this, query, count);
    if (this.name === 'themes')
      request.addEventListener(
        'success',
        () => {
          const tx = db.transaction(['themes', 'themeBodies'], 'readwrite');
          void Promise.all([
            tx.objectStore('themes').delete('vanishing'),
            tx.objectStore('themeBodies').delete('vanishing'),
            tx.done,
          ]).then(() => deleted.resolve(), deleted.reject);
        },
        { once: true },
      );
    return request;
  });
  const listing = await listThemes(store);
  await deleted.promise;
  expect(listing.failed).toBe(false);
  expect(listing.themes.map(({ id }) => id)).toEqual([...BUILT_IN_IDS, 'vanishing']);
  expect(await store.get('vanishing')).toBeNull();
  expect(warn.mock.calls).toEqual([]);
  expect(error.mock.calls).toEqual([]);
});

const dark: StudioTheme = {
  ...custom('house', 'House'),
  config: { colors: { text: { light: '#111111', dark: '#eeeeee' } } },
};

it.each([
  ['the folder and it has dark colors', dark, true, 'auto'],
  ['the folder and it has no dark colors', custom('house', 'House'), true, undefined],
  ['the browser and it has dark colors', dark, false, undefined],
  ['the browser and its file sets a dark mode', { ...dark, darkMode: 'force' }, false, undefined],
] as const)(
  'a default from %s starts charts in dark mode %#',
  async (_name, theme, own, darkMode) => {
    const { store } = await setup();
    await save(store, theme);
    await store.setDefaultId(theme.id);
    const themes = withFolderTheme(store, () => ({ theme: own ? theme : null }));
    expect(await defaultTheme(themes)).toEqual({
      id: theme.id,
      name: theme.name,
      config: theme.config,
      footer: theme.footer,
      ...(darkMode && { darkMode }),
    });
    const rows = (await listThemes(themes)).themes.slice(BUILT_IN_IDS.length);
    expect(rows.map(({ id, source }) => ({ id, source }))).toEqual([
      { id: 'house', source: own ? 'folder' : undefined },
    ]);
  },
);
