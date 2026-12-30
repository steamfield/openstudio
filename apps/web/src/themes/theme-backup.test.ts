import 'fake-indexeddb/auto';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import type { ThemeMeta } from '@openstudio/library/theme-types';
import { wrap } from 'idb';
import { expect, test } from 'vitest';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { seedRawThemes } from '../test/storage';
import { restoreThemeEntries, themeBackupEntries } from './theme-backup';
import { fontBytes as bytes } from './theme-font.test-support';
import { readThemeFile, saveTheme } from './theme-library';

function themeFor(assetId: string): StudioTheme {
  return {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: { fonts: { family: 'Herald Sans' } },
    fonts: [{ family: 'Herald Sans', weight: '400', style: 'normal', assetId }],
    footer: { attribution: true },
  };
}
async function herald() {
  const store = createMemoryThemeStore();
  const theme = themeFor(await store.putAsset(new Blob([bytes])));
  await saveTheme(store, theme, null);
  return { store, theme };
}
function defaultEntry(id: unknown, version = 1) {
  return {
    name: 'themes/default.json',
    bytes: new TextEncoder().encode(
      JSON.stringify({ format: 'openstudio-theme-default', version, id }),
    ),
  };
}
const empty = { imported: [], copied: [], identical: [], failed: [] };

test.each(['herald', null])('backs up self-contained themes with default %s', async (id) => {
  const { store, theme } = await herald();
  await store.setDefaultId(id);
  const result = await themeBackupEntries(store);
  expect(result.failed).toEqual([]);
  expect(result.entries.map(({ name }) => name)).toEqual([
    'themes/herald.theme.json',
    'themes/default.json',
  ]);
  expect(await readThemeFile(result.entries[0].bytes)).toEqual({
    ...theme,
    fonts: theme.fonts.map((font) => ({ ...font, data: encodeFontData(bytes) })),
  });
  expect(result.entries[1]).toEqual(defaultEntry(id));
});

const unreadable: { status: ThemeMeta['status']; body: string }[] = [
  { status: 'damaged', body: '{ broken' },
  { status: 'newer', body: '{"format":"openstudio-theme","version":2,"name":"Future theme"}' },
];
test.each(unreadable)('backs up a $status theme as verbatim raw JSON', async ({ status, body }) => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  await seedRawThemes(
    [
      {
        meta: {
          id: 'unreadable',
          name: 'Unreadable',
          status,
          editable: true,
          revision: 1,
          updatedAt: 1,
          assetIds: [],
        },
        body,
      },
    ],
    factory,
  );
  expect(await themeBackupEntries(themes)).toEqual({
    entries: [
      { name: 'themes/unreadable.raw.json', bytes: new TextEncoder().encode(body) },
      defaultEntry(null),
    ],
    failed: [],
  });
});

test('reports a missing font without losing the rest of the backup', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const theme = themeFor(await themes.putAsset(new Blob([bytes])));
  await saveTheme(themes, theme, null);
  const ledger = {
    ...theme,
    id: 'ledger',
    name: 'Ledger',
    config: { colors: { background: '#fafafa' } },
    fonts: [],
  };
  await saveTheme(themes, ledger, null);
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('No database');
  await db.delete('themeAssets', theme.fonts[0].assetId);
  const backup = await themeBackupEntries(themes);
  db.close();
  expect(backup.entries.map((entry) => entry.name)).toEqual([
    'themes/herald.theme.json',
    'themes/ledger.theme.json',
    'themes/default.json',
  ]);
  expect(backup.failed).toEqual([
    {
      name: 'Herald',
      missingFonts: ['Herald Sans'],
      reason: '“Herald” was backed up without Herald Sans. The font file is missing.',
    },
  ]);
  const target = createMemoryThemeStore();
  const restored = [{ ...theme, fonts: [] }, ledger];
  expect(await restoreThemeEntries(target, backup.entries)).toEqual({
    ...empty,
    imported: restored,
  });
  expect((await target.list()).map((row) => JSON.parse(row.body))).toEqual(restored);
});

test('restores themes and the default into an empty store', async () => {
  const { store, theme } = await herald();
  await store.setDefaultId('herald');
  const { entries } = await themeBackupEntries(store);
  const target = createMemoryThemeStore();
  expect(await restoreThemeEntries(target, entries)).toEqual({ ...empty, imported: [theme] });
  expect((await target.list()).map(({ body }) => JSON.parse(body))).toEqual([theme]);
  expect(await target.getDefaultId()).toBe('herald');
});

test('reports identical themes without writing them again', async () => {
  const { store } = await herald();
  const { entries } = await themeBackupEntries(store);
  const before = await store.list();
  expect(await restoreThemeEntries(store, entries)).toEqual({ ...empty, identical: ['Herald'] });
  expect(await store.list()).toEqual(before);
});

test('copies a differing theme and adopts the actual copy as the default', async () => {
  const { store, theme } = await herald();
  await store.setDefaultId('herald');
  const { entries } = await themeBackupEntries(store);
  const target = createMemoryThemeStore();
  await target.putAsset(new Blob([bytes]));
  const existing = { ...theme, name: 'Existing Herald' };
  await saveTheme(target, existing, null);
  const copy = { ...theme, id: 'copy-of-herald', name: 'Copy of Herald' };
  expect(await restoreThemeEntries(target, entries)).toEqual({
    ...empty,
    imported: [copy],
    copied: [{ from: 'Herald', to: 'Copy of Herald' }],
  });
  expect(
    (await target.list())
      .map(({ body }) => JSON.parse(body))
      .sort((a, b) => a.id.localeCompare(b.id)),
  ).toEqual([copy, existing]);
  expect(await target.getDefaultId()).toBe('copy-of-herald');
});

test('keeps this browser’s existing default', async () => {
  const { store } = await herald();
  await store.setDefaultId('herald');
  const { entries } = await themeBackupEntries(store);
  await store.setDefaultId('clarity');
  expect(await restoreThemeEntries(store, entries)).toEqual({ ...empty, identical: ['Herald'] });
  expect(await store.getDefaultId()).toBe('clarity');
});

test('reports an unavailable default target', async () => {
  const store = createMemoryThemeStore();
  expect(await restoreThemeEntries(store, [defaultEntry('missing')])).toEqual({
    ...empty,
    failed: [
      {
        name: 'themes/default.json',
        reason: 'The default theme “missing” is not available. The current default was kept.',
      },
    ],
  });
  expect(await store.getDefaultId()).toBeNull();
});

test('does not adopt an unrelated stored theme when the backup theme is refused', async () => {
  const { store } = await herald();
  const invalid = { name: 'themes/herald.theme.json', bytes: new TextEncoder().encode('{}') };
  expect(await restoreThemeEntries(store, [invalid, defaultEntry('herald')])).toEqual({
    ...empty,
    failed: [
      { name: invalid.name, reason: 'The theme\'s "format" field must be "openstudio-theme".' },
      {
        name: 'themes/default.json',
        reason: 'The default theme “herald” is not available. The current default was kept.',
      },
    ],
  });
  expect(await store.getDefaultId()).toBeNull();
});

test('adopts a built-in default without a theme entry', async () => {
  const store = createMemoryThemeStore();
  expect(await restoreThemeEntries(store, [defaultEntry('broadsheet')])).toEqual(empty);
  expect(await store.getDefaultId()).toBe('broadsheet');
});

test.each([
  { name: 'null', entry: { name: 'themes/default.json', bytes: new TextEncoder().encode('null') } },
  { name: 'numeric id', entry: defaultEntry(7) },
  { name: 'newer version', entry: defaultEntry('herald', 2) },
])('refuses a default with $name', async ({ entry }) => {
  const store = createMemoryThemeStore();
  expect(await restoreThemeEntries(store, [entry])).toEqual({
    ...empty,
    failed: [{ name: entry.name, reason: 'This file is not a supported theme default.' }],
  });
  expect(await store.getDefaultId()).toBeNull();
});

test('refuses a malformed theme file with its field error', async () => {
  const store = createMemoryThemeStore();
  const entry = { name: 'broken.theme.json', bytes: new TextEncoder().encode('{}') };
  expect(await restoreThemeEntries(store, [entry])).toEqual({
    ...empty,
    failed: [
      { name: entry.name, reason: 'The theme\'s "format" field must be "openstudio-theme".' },
    ],
  });
  expect(await store.list()).toEqual([]);
});

test.each([
  { status: 'damaged', body: '{"name":"Damaged theme"}', name: 'Damaged theme' },
  {
    status: 'newer',
    body: '{"format":"openstudio-theme","version":2,"name":"Future theme"}',
    name: 'Future theme',
  },
  { status: 'unreadable name', body: '{ broken', name: 'unreadable' },
])('reports a $status raw entry without restoring it', async ({ body, name }) => {
  const store = createMemoryThemeStore();
  const entry = { name: 'themes/unreadable.raw.json', bytes: new TextEncoder().encode(body) };
  expect(await restoreThemeEntries(store, [entry])).toEqual({
    ...empty,
    failed: [
      { name: entry.name, reason: `“${name}” could not be read when this backup was made.` },
    ],
  });
  expect(await store.list()).toEqual([]);
});
