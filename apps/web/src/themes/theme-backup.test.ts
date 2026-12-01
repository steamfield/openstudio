import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { wrap } from 'idb';
import { expect, test } from 'vitest';
import { createMemoryThemeStore, openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { seedRawThemes } from '../test/storage';
import { restoreThemeEntries, themeBackupEntries } from './theme-backup';
import { readThemeFile, saveTheme } from './theme-library';

const bytes = new Uint8Array(
  readFileSync(new URL('../assets/fonts/IBMPlexMono-Regular.woff2', import.meta.url)),
);
async function herald() {
  const store = createMemoryThemeStore();
  const assetId = await store.putAsset(new Blob([bytes]));
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: { fonts: { family: 'Herald Sans' } },
    fonts: [{ family: 'Herald Sans', weight: '400', style: 'normal', assetId }],
    footer: { attribution: true },
  };
  await saveTheme(store, theme, null);
  return { store, theme };
}

test('backs up self-contained themes and the default, including no default', async () => {
  const { store, theme } = await herald();
  for (const id of ['herald', null]) {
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
    expect(JSON.parse(new TextDecoder().decode(result.entries[1].bytes))).toEqual({
      format: 'openstudio-theme-default',
      version: 1,
      id,
    });
  }
});

test('preserves unreadable bodies and reports a missing font without losing the rest of the backup', async () => {
  const factory = new IDBFactory();
  const { themes } = await openThemeStore(factory);
  const { theme } = await herald();
  await themes.putAsset(new Blob([bytes]));
  await saveTheme(themes, theme, null);
  await seedRawThemes(
    [
      {
        meta: {
          id: 'damaged',
          name: 'Damaged',
          status: 'damaged',
          editable: true,
          revision: 1,
          updatedAt: 1,
          assetIds: [],
        },
        body: '{ broken',
      },
    ],
    factory,
  );
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('No database');
  await db.delete('themeAssets', theme.fonts[0].assetId);
  const result = await themeBackupEntries(themes);
  expect(
    result.entries.map(({ name, bytes }) => ({ name, text: new TextDecoder().decode(bytes) })),
  ).toEqual([
    { name: 'themes/damaged.raw.json', text: '{ broken' },
    {
      name: 'themes/default.json',
      text: '{"format":"openstudio-theme-default","version":1,"id":null}',
    },
  ]);
  expect(result.failed).toEqual([
    {
      name: 'Herald',
      reason:
        '“Herald” could not be backed up: This theme uses a font file that is no longer stored. Upload the font again.',
    },
  ]);
  db.close();
});

test('restores themes and the default, skips identical themes and copies collisions without replacing', async () => {
  const { store: source, theme } = await herald();
  await source.setDefaultId('herald');
  const { entries } = await themeBackupEntries(source);
  const target = createMemoryThemeStore();
  expect(await restoreThemeEntries(target, entries)).toEqual({
    imported: [theme],
    copied: [],
    failed: [],
  });
  expect(await target.getDefaultId()).toBe('herald');
  const before = await target.list();
  expect(await restoreThemeEntries(target, entries)).toEqual({
    imported: [],
    copied: [],
    failed: [],
  });
  expect(await target.list()).toEqual(before);
  const changed = { ...theme, name: 'Existing Herald' };
  await saveTheme(target, changed, 1);
  await target.setDefaultId(null);
  const copy = { ...theme, id: 'copy-of-herald', name: 'Copy of Herald' };
  expect(await restoreThemeEntries(target, entries)).toEqual({
    imported: [copy],
    copied: ['Herald'],
    failed: [],
  });
  expect(
    (await target.list())
      .map(({ body }) => JSON.parse(body))
      .sort((a, b) => a.id.localeCompare(b.id)),
  ).toEqual([copy, changed]);
  expect(await target.getDefaultId()).toBe('copy-of-herald');
});

test('keeps an existing default and reports missing or invalid default targets and malformed themes', async () => {
  const { store } = await herald();
  const entry = (value: unknown) => ({
    name: 'themes/default.json',
    bytes: new TextEncoder().encode(JSON.stringify(value)),
  });
  const valid = { format: 'openstudio-theme-default', version: 1, id: 'missing' };
  expect(await restoreThemeEntries(store, [entry(valid)])).toEqual({
    imported: [],
    copied: [],
    failed: [
      {
        name: 'themes/default.json',
        reason: 'The default theme “missing” is not available. The current default was kept.',
      },
    ],
  });
  for (const value of [null, { ...valid, id: 7 }, { ...valid, version: 2 }]) {
    expect(await restoreThemeEntries(store, [entry(value)])).toEqual({
      imported: [],
      copied: [],
      failed: [
        { name: 'themes/default.json', reason: 'This file is not a supported theme default.' },
      ],
    });
  }
  await store.setDefaultId('herald');
  const { entries } = await themeBackupEntries(store);
  await store.setDefaultId('clarity');
  expect(await restoreThemeEntries(store, entries)).toEqual({
    imported: [],
    copied: [],
    failed: [],
  });
  expect(await store.getDefaultId()).toBe('clarity');
  const malformed = { name: 'broken.theme.json', bytes: new TextEncoder().encode('{}') };
  const result = await restoreThemeEntries(store, [malformed]);
  expect(result.imported).toEqual([]);
  expect(result.copied).toEqual([]);
  expect(result.failed).toEqual([
    { name: malformed.name, reason: 'The theme\'s "format" field must be "openstudio-theme".' },
  ]);
});
