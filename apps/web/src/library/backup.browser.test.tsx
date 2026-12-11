/** Library backup controls, multi-file and zip project imports, and cross-tab refresh. */

import { serializeProject } from '@openstudio/core/project';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import mediumURL from '@openstudio/fonts/files/IBMPlexMono-Medium.woff2?url';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { wrap } from 'idb';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { announceLibraryChange } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { woff2Bytes } from '../test/fonts';
import { failChartWrites, failThemeWrites, seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';
import { readThemeFile } from '../themes/theme-library';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function jsonFile(name: string, contents: string): File {
  return new File([contents], name, { type: 'application/json' });
}

/** The harness creates a fresh chart id; read it through the chart's public library link. */
async function sampleBackupName(studio: Studio): Promise<string> {
  const link = await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).findElement();
  const route = parseAppRoute(link.getAttribute('href') ?? '');
  if (route.name !== 'chart') throw new Error('The sample link does not name a chart.');
  return `amazon-pulls-away-from-its-peers-${route.id.slice(0, 8)}.studio.json`;
}

function captureBinaryDownloads() {
  const files: { name: string; bytes: Promise<Uint8Array> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({
      name: this.download,
      bytes: fetch(this.href)
        .then((response) => response.arrayBuffer())
        .then((buffer) => new Uint8Array(buffer)),
    });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  return files;
}

async function uploadProjects(studio: Studio, files: File[]) {
  const button = studio.getByRole('button', { name: 'Import projects', exact: true });
  await expect.element(button).toBeEnabled();
  const main = await studio.getByRole('main').findElement();
  const input = main.querySelector('input[type=file]');
  if (!input) throw new Error('Import projects is missing its file input.');
  const activate = vi.fn((event: Event) => event.preventDefault());
  input.addEventListener('click', activate, { once: true });
  await button.click();
  expect(activate).toHaveBeenCalledOnce();
  await studio.userEvent.upload(input, files);
}

test('Back up all and Import projects are enabled on the library', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect
    .element(studio.getByRole('button', { name: 'Back up all', exact: true }))
    .toBeEnabled();
  await expect
    .element(studio.getByRole('button', { name: 'Import projects', exact: true }))
    .toBeEnabled();
});

test('importing three project files adds them to the library and shows the imported count', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await uploadProjects(studio, [
    jsonFile('first.studio.json', serializeProject(titledChart('Imported one'))),
    jsonFile('second.studio.json', serializeProject(titledChart('Imported two'))),
    jsonFile('third.studio.json', serializeProject(titledChart('Imported three'))),
  ]);

  await expect.element(studio.getByText('Imported 3 charts.', { exact: true })).toBeVisible();
  for (const title of [SAMPLE_TITLE, 'Imported one', 'Imported two', 'Imported three']) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('4 charts', { exact: true })).toBeVisible();
});

test('importing valid and malformed files reports the unreadable file by name and reason', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await uploadProjects(studio, [
    jsonFile('first.studio.json', serializeProject(titledChart('Valid first'))),
    jsonFile('broken.studio.json', '{ unreadable'),
    jsonFile('second.studio.json', serializeProject(titledChart('Valid second'))),
  ]);

  await expect
    .element(studio.getByRole('status').filter({ hasText: 'could not be imported' }))
    .toHaveTextContent(
      '1 file could not be importedImported 2 charts. Check the files below, then import them again.broken.studio.json: Not valid JSON.',
    );
  for (const title of [SAMPLE_TITLE, 'Valid first', 'Valid second']) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('3 charts', { exact: true })).toBeVisible();
});

test('Back up all downloads a zip with ok charts, verbatim raw charts, and no deleted charts', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: [titledChart('Second chart')],
  });
  const rawDamaged = '  { damaged with crlf\r\nsecond line\n';
  await seedDamagedChart(rawDamaged);
  // Delete the second chart so it stays soft-deleted in the store.
  await studio.getByRole('button', { name: 'Actions for Second chart', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(studio.getByRole('link', { name: 'Second chart', exact: true }))
    .not.toBeInTheDocument();

  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  expect(downloads[0].name).toMatch(/^openstudio-backup-\d{4}-\d{2}-\d{2}\.zip$/);

  const archive = unzipSync(await downloads[0].bytes);
  const names = Object.keys(archive).sort();
  expect(names).toEqual([
    await sampleBackupName(studio),
    'damaged-chart-damaged-.raw.json',
    'themes/default.json',
  ]);
  expect(JSON.parse(strFromU8(archive['themes/default.json']))).toEqual({
    format: 'openstudio-theme-default',
    version: 1,
    id: null,
  });
  const studioEntry = names.find((name) => name.endsWith('.studio.json'));
  const rawEntry = names.find((name) => name.endsWith('.raw.json'));
  expect(studioEntry).toBeDefined();
  expect(rawEntry).toBeDefined();
  expect(JSON.parse(strFromU8(archive[studioEntry!])).spec.chrome.title).toBe(SAMPLE_TITLE);
  expect(strFromU8(archive[rawEntry!])).toBe(rawDamaged);
});

test('importing a backup zip restores every readable entry as a new chart', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const zipBytes = zipSync({
    'alpha-12345678.studio.json': strToU8(serializeProject(titledChart('Zip alpha'))),
    'beta-87654321.studio.json': strToU8(serializeProject(titledChart('Zip beta'))),
  });
  const zipFile = new File([zipBytes], 'openstudio-backup-2026-11-28.zip', {
    type: 'application/zip',
  });

  await uploadProjects(studio, [zipFile]);

  await expect.element(studio.getByText('Imported 2 charts.', { exact: true })).toBeVisible();
  for (const title of [SAMPLE_TITLE, 'Zip alpha', 'Zip beta']) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('3 charts', { exact: true })).toBeVisible();
});

test('library refreshes title and edited time when another tab announces a library change', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const sampleLink = studio.getByRole('link', { name: SAMPLE_TITLE, exact: true });
  await expect.element(sampleLink).toBeVisible();

  const { store } = await openStore();
  const [original] = await store.list();
  const record = await store.get(original.id);
  if (!record) throw new Error('Expected seeded chart to exist in store.');

  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  await store.put({
    meta: { ...record.meta, updatedAt: twoHoursAgo },
    body: record.body,
  });
  announceLibraryChange(original.id);
  await expect.element(studio.getByText('Edited 2 hours ago', { exact: true })).toBeVisible();

  await store.put({
    meta: { ...record.meta, title: 'Renamed in another tab', updatedAt: Date.now() },
    body: record.body,
  });
  announceLibraryChange(original.id);

  await expect
    .element(studio.getByRole('link', { name: 'Renamed in another tab', exact: true }))
    .toBeVisible();
  await expect.element(sampleLink).not.toBeInTheDocument();
  await expect.element(studio.getByText('Edited just now', { exact: true })).toBeVisible();
});

test('a full store partway through an import keeps the charts already saved and names every file not saved', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(studio.getByRole('link', { name: SAMPLE_TITLE, exact: true })).toBeVisible();
  // Let the first chart body save, then make the browser report a full quota for the rest.
  const regularPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, value, key) {
    const request = regularPut.call(this, value, key);
    if (this.name === 'bodies') failChartWrites();
    return request;
  };
  onTestFinished(() => {
    IDBObjectStore.prototype.put = regularPut;
  });

  await uploadProjects(studio, [
    jsonFile('first.studio.json', serializeProject(titledChart('Saved first'))),
    jsonFile('broken.studio.json', '{ unreadable'),
    jsonFile('second.studio.json', serializeProject(titledChart('Unsaved second'))),
    jsonFile('third.studio.json', serializeProject(titledChart('Unsaved third'))),
  ]);

  const full = 'This browser is out of space.';
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'could not be imported' }))
    .toHaveTextContent(
      `3 files could not be importedImported 1 chart. Check the files below, then import them again.broken.studio.json: Not valid JSON.second.studio.json: ${full}third.studio.json: ${full}`,
    );
  for (const title of [SAMPLE_TITLE, 'Saved first']) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('2 charts', { exact: true })).toBeVisible();
});

test('selecting more than 500 files refuses the whole selection with one notice', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const contents = serializeProject(titledChart('Too many'));
  const files = Array.from({ length: 501 }, (_, index) =>
    jsonFile(`chart-${index + 1}.studio.json`, contents),
  );

  await uploadProjects(studio, files);

  await expect
    .element(
      studio.getByText('Import accepts at most 500 files at once; 501 were selected.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(studio.getByText('1 chart', { exact: true })).toBeVisible();
});

test('thirty-seven refused files show the count as the title and list ten with the rest counted', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const files = Array.from({ length: 37 }, (_, index) =>
    jsonFile(`broken-${String(index + 1).padStart(2, '0')}.studio.json`, '{ unreadable'),
  );

  await uploadProjects(studio, files);

  const notice = studio.getByRole('alert').filter({ hasText: 'could not be imported' });
  await expect.element(notice.getByText('37 files could not be imported')).toBeVisible();
  await expect
    .element(notice.getByText('No charts were imported. Check the files below, then try again.'))
    .toBeVisible();
  await expect.poll(() => notice.getByRole('listitem').elements().length).toBe(11);
  await expect.element(notice.getByText('broken-10.studio.json: Not valid JSON.')).toBeVisible();
  await expect.element(notice.getByText('broken-11.studio.json')).not.toBeInTheDocument();
  await expect.element(notice.getByText('and 27 more')).toBeVisible();
});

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
    charts: [titledChart('Second'), titledChart('Third')],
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

  await uploadProjects(studio, [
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
  await uploadProjects(studio, [new File([bytes], 'backup.zip', { type: 'application/zip' })]);
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'could not be imported' }))
    .toHaveTextContent(
      '1 file could not be importedImported 1 theme. Check the files below, then import them again.chart.studio.json: This browser is out of space.',
    );
  const { themes } = await openThemeStore();
  expect((await themes.list()).map(({ body }) => JSON.parse(body))).toEqual([theme]);
});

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
    .element(studio.getByRole('status').filter({ hasText: 'Some themes could not be backed up' }))
    .toHaveTextContent(
      'Some themes could not be backed up“Herald” could not be backed up: This theme uses a font file that is no longer stored. Upload the font again.',
    );
  await expect.poll(() => downloads.length).toBe(1);
  const archive = unzipSync(await downloads[0].bytes);
  expect(Object.keys(archive).sort()).toEqual([
    await sampleBackupName(studio),
    'themes/default.json',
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
  await uploadProjects(studio, [new File([bytes], 'backup.zip', { type: 'application/zip' })]);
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
