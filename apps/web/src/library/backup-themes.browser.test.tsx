/** Exercises backups with themes: restoring charts and themes, missing assets, listing failures, defaults and quota. */

import { serializeProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import mediumURL from '@openstudio/fonts/files/IBMPlexMono-Medium.woff2?url';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { wrap } from 'idb';
import { expect, onTestFinished, test, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { woff2Bytes } from '../test/fonts';
import { failChartWrites, failThemeWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { readThemeFile } from '../themes/theme-library';
import {
  captureBinaryDownloads,
  importCopies,
  jsonFile,
  sampleBackupName,
  uploadProjects,
} from './backup.test-support';

async function fontTheme() {
  const bytes = await woff2Bytes();
  const theme = await readThemeFile(
    strToU8(
      JSON.stringify({
        format: 'openstudio-theme',
        version: 1,
        id: 'herald',
        name: 'Herald',
        config: { fonts: { family: 'Herald Sans' } },
        fonts: [
          {
            family: 'Herald Sans',
            weight: '400',
            style: 'normal',
            assetId: 'file',
            data: encodeFontData(bytes),
          },
        ],
        footer: { attribution: true },
      }),
    ),
  );
  return { bytes, theme };
}

test('a backup restored into emptied stores imports three charts and one theme and lists it in Layout', async () => {
  const regular = await woff2Bytes();
  const response = await fetch(mediumURL);
  if (!response.ok) throw new Error(`Could not fetch medium test font: HTTP ${response.status}.`);
  const medium = new Uint8Array(await response.arrayBuffer());
  const theme = await readThemeFile(
    strToU8(
      JSON.stringify({
        format: 'openstudio-theme',
        version: 1,
        id: 'herald',
        name: 'Herald',
        config: {
          fonts: { family: '"Herald Sans", Inter, sans-serif', weights: { semibold: 500 } },
          chrome: { title: { fontWeight: 400 } },
        },
        fonts: [
          {
            family: 'Herald Sans',
            weight: '400',
            style: 'normal',
            assetId: 'regular',
            data: encodeFontData(regular),
          },
          {
            family: 'Herald Sans',
            weight: '500',
            style: 'normal',
            assetId: 'medium',
            data: encodeFontData(medium),
          },
        ],
        footer: { attribution: true },
      }),
    ),
  );
  const studio = await renderStudio({
    hash: '#/',
    project: withTheme(titledChart(SAMPLE_TITLE), theme),
    charts: [
      chartProject('bar', { seed: 2, title: 'Second' }),
      chartProject('line', { seed: 3, title: 'Third' }),
    ],
    themes: { stored: [theme], defaultId: 'herald', assets: [regular, medium] },
  });
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  const bytes = await downloads[0].bytes;
  const { store } = await openStore();
  for (const meta of await store.list()) await store.delete(meta.id, Date.now());
  const { themes } = await openThemeStore();
  await themes.delete('herald');
  await themes.setDefaultId(null);
  const db = await wrap(indexedDB.open(THEMES_DB));
  if (!db) throw new Error('No theme database');
  await db.clear('themeAssets');
  db.close();
  const loaded = () =>
    [...document.fonts]
      .filter((face) => face.family === 'Herald Sans')
      .map((face) => ({ weight: face.weight, status: face.status }));
  await expect.poll(loaded).toEqual([]);

  await importCopies(studio, [
    new File([new Uint8Array(bytes)], 'backup.zip', { type: 'application/zip' }),
  ]);
  await expect
    .element(studio.getByText('Imported 3 charts and 1 theme.', { exact: true }))
    .toBeVisible();
  expect(await themes.getDefaultId()).toBe('herald');
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await expect
    .element(
      studio.getByRole('row', {
        name: 'Herald In use · Default for new charts · Yours',
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.poll(loaded).toEqual([
    { weight: '400', status: 'loaded' },
    { weight: '500', status: 'loaded' },
  ]);
});

test('theme entries still import when the separate chart store refuses a chart write', async () => {
  const studio = await renderStudio({ hash: '#/' });
  failChartWrites();
  const theme = {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: {},
    fonts: [],
    footer: { attribution: true },
  };
  const bytes = zipSync({
    'chart.studio.json': strToU8(serializeProject(titledChart('Refused chart'))),
    'themes/herald.theme.json': strToU8(JSON.stringify(theme)),
  });
  await importCopies(studio, [new File([bytes], 'backup.zip', { type: 'application/zip' })]);
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'could not be imported' }))
    .toHaveTextContent(
      '1 file could not be importedImported 1 theme. Check the files below, then import them again.chart.studio.json: This browser is out of space.',
    );
  const { themes } = await openThemeStore();
  expect((await themes.list()).map(({ body }) => JSON.parse(body))).toEqual([theme]);
});

test('a missing theme asset warns once by theme name and still downloads the chart backup', async () => {
  const { bytes, theme } = await fontTheme();
  const studio = await renderStudio({ hash: '#/', themes: { stored: [theme], assets: [bytes] } });
  const db = await wrap(indexedDB.open(THEMES_DB));
  if (!db) throw new Error('No theme database');
  await db.delete('themeAssets', theme.fonts[0].assetId);
  db.close();
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Fonts missing from the backup' }))
    .toHaveTextContent(
      'Fonts missing from the backup“Herald” was backed up without Herald Sans. The font file is missing.',
    );
  await expect.poll(() => downloads.length).toBe(1);
  const archive = unzipSync(await downloads[0].bytes);
  expect(Object.keys(archive).sort()).toEqual([
    await sampleBackupName(studio),
    'themes/default.json',
    'themes/herald.theme.json',
  ]);
  const { themes } = await openThemeStore();
  await themes.delete('herald');
  await importCopies(studio, [
    new File([new Uint8Array(await downloads[0].bytes)], 'backup.zip', { type: 'application/zip' }),
  ]);
  await expect
    .element(studio.getByText('Imported 1 chart and 1 theme.', { exact: true }))
    .toBeVisible();
  expect((await themes.list()).map((row) => JSON.parse(row.body))).toEqual([
    { ...theme, fonts: [] },
  ]);
});

test('a theme listing failure leaves chart backups downloadable with one theme warning', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const getAll = IDBObjectStore.prototype.getAll;
  const reads = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'themes') throw new DOMException('Theme reads unavailable', 'UnknownError');
    return getAll.apply(this, args);
  });
  onTestFinished(() => reads.mockRestore());
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Some themes could not be backed up' }))
    .toHaveTextContent(
      'Some themes could not be backed upThe themes could not be backed up: This browser could not access the theme library.',
    );
  await expect.poll(() => downloads.length).toBe(1);
  expect(Object.keys(unzipSync(await downloads[0].bytes))).toEqual([
    await sampleBackupName(studio),
  ]);
});

test('a theme asset read failure preserves charts and reports that theme', async () => {
  const { bytes, theme } = await fontTheme();
  const studio = await renderStudio({ hash: '#/', themes: { stored: [theme], assets: [bytes] } });
  const get = IDBObjectStore.prototype.get;
  const reads = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'themeAssets')
      throw new DOMException('Theme reads unavailable', 'UnknownError');
    return get.call(this, key);
  });
  onTestFinished(() => reads.mockRestore());
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Some themes could not be backed up' }))
    .toHaveTextContent(
      'Some themes could not be backed up“Herald” could not be backed up: This browser could not access the theme library.',
    );
  await expect.poll(() => downloads.length).toBe(1);
  expect(Object.keys(unzipSync(await downloads[0].bytes)).sort()).toEqual([
    await sampleBackupName(studio),
    'themes/default.json',
  ]);
});

test('a default read failure preserves charts and backed-up themes', async () => {
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: {},
    fonts: [],
    footer: { attribution: true },
  };
  const studio = await renderStudio({ hash: '#/', themes: { stored: [theme] } });
  const get = IDBObjectStore.prototype.get;
  const reads = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'settings') throw new DOMException('Theme reads unavailable', 'UnknownError');
    return get.call(this, key);
  });
  onTestFinished(() => reads.mockRestore());
  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Some themes could not be backed up' }))
    .toHaveTextContent(
      'Some themes could not be backed upThe default theme could not be backed up: This browser could not access the theme library.',
    );
  await expect.poll(() => downloads.length).toBe(1);
  expect(Object.keys(unzipSync(await downloads[0].bytes))).toEqual([
    'themes/herald.theme.json',
    await sampleBackupName(studio),
  ]);
});

test('importing an identical theme reports that it is already in this browser', async () => {
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: {},
    fonts: [],
    footer: { attribution: true },
  };
  const studio = await renderStudio({ hash: '#/', themes: { stored: [theme] } });
  await uploadProjects(studio, [jsonFile('herald.theme.json', JSON.stringify(theme))]);
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'already in this browser' }))
    .toHaveTextContent('“Herald” is already in this browser.');
});

test('theme quota failure imports charts but refuses the theme and its default', async () => {
  const studio = await renderStudio({ hash: '#/' });
  failThemeWrites();
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id: 'herald',
    name: 'Herald',
    config: {},
    fonts: [],
    footer: { attribution: true },
  };
  const bytes = zipSync({
    'chart.studio.json': strToU8(serializeProject(titledChart('Imported chart'))),
    'themes/herald.theme.json': strToU8(JSON.stringify(theme)),
    'themes/default.json': strToU8(
      JSON.stringify({ format: 'openstudio-theme-default', version: 1, id: 'herald' }),
    ),
  });
  await importCopies(studio, [new File([bytes], 'backup.zip', { type: 'application/zip' })]);
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'could not be imported' }))
    .toHaveTextContent(
      '2 files could not be importedImported 1 chart. Check the files below, then import them again.themes/herald.theme.json: This browser is out of space.themes/default.json: The default theme “herald” is not available. The current default was kept.',
    );
  const { themes } = await openThemeStore();
  expect(await themes.list()).toEqual([]);
  expect(await themes.getDefaultId()).toBeNull();
  await expect
    .element(studio.getByRole('link', { name: 'Imported chart', exact: true }))
    .toBeVisible();
});
