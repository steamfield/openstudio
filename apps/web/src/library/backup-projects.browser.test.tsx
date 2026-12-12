/** Exercises Back up all and Import projects for charts: downloads, imported counts, unreadable files, full stores and refused selections. */

import { serializeProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test } from 'vitest';
import { announceLibraryChange } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { SAMPLE_TITLE } from '../test/document-menu';
import { failChartWrites, seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';
import {
  captureBinaryDownloads,
  jsonFile,
  sampleBackupName,
  uploadProjects,
} from './backup.test-support';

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
    jsonFile(
      'first.studio.json',
      serializeProject(chartProject('line', { title: 'Imported one' })),
    ),
    jsonFile(
      'second.studio.json',
      serializeProject(chartProject('line', { title: 'Imported two' })),
    ),
    jsonFile(
      'third.studio.json',
      serializeProject(chartProject('line', { title: 'Imported three' })),
    ),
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
    jsonFile('first.studio.json', serializeProject(chartProject('line', { title: 'Valid first' }))),
    jsonFile('broken.studio.json', '{ unreadable'),
    jsonFile(
      'second.studio.json',
      serializeProject(chartProject('line', { title: 'Valid second' })),
    ),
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
    charts: [chartProject('line', { title: 'Second chart' })],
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
    jsonFile('first.studio.json', serializeProject(chartProject('line', { title: 'Saved first' }))),
    jsonFile('broken.studio.json', '{ unreadable'),
    jsonFile(
      'second.studio.json',
      serializeProject(chartProject('line', { title: 'Unsaved second' })),
    ),
    jsonFile(
      'third.studio.json',
      serializeProject(chartProject('line', { title: 'Unsaved third' })),
    ),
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
  const contents = serializeProject(chartProject('line', { title: 'Too many' }));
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
