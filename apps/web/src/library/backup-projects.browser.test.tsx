/** Exercises Back up all and Import projects for charts: downloads, project filing, imported counts, the Just imported links and filter, unreadable files, full stores and refused selections. */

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
import { editorHref, storedCharts, withId } from './chart-links.test-support';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function justImported(studio: Studio) {
  return studio.getByRole('status').filter({ hasText: 'Just imported' });
}

function listedCharts(studio: Studio) {
  return studio.getByRole('list', { name: 'Charts', exact: true });
}

/** The names of the links in `scope`, in order, once `first` is among them. */
async function linkNames(scope: ReturnType<Studio['getByRole']>, first: string) {
  await expect.element(scope.getByRole('link', { name: first, exact: true })).toBeVisible();
  return scope
    .getByRole('link')
    .elements()
    .map((link) => link.textContent);
}

/** The id of the one stored chart titled `title` that is not in `except`. */
async function idOf(title: string, except: string[] = []): Promise<string> {
  const matches = (await storedCharts()).filter(
    (chart) => chart.title === title && !except.includes(chart.id),
  );
  if (matches.length !== 1) throw new Error(`Expected one new chart titled ${title}.`);
  return matches[0].id;
}

/** Imports `titles` as project files and waits until the library links every one. */
async function importTitles(studio: Studio, titles: string[]) {
  await uploadProjects(studio, titles.map(importedFile));
  // An earlier import's notice can read the same, so wait for this import's own links.
  for (const title of titles) {
    const name = new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · ID `);
    await expect.element(justImported(studio).getByRole('link', { name })).toBeVisible();
  }
}

function importedFile(title: string) {
  return jsonFile(`${title}.studio.json`, serializeProject(chartProject('line', { title })));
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

  await expect
    .element(justImported(studio).getByText('Just imported 3 charts', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText('Imported 3 charts.', { exact: true }))
    .not.toBeInTheDocument();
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
  const first = await idOf('Valid first');
  const second = await idOf('Valid second');
  expect(await linkNames(justImported(studio), withId('Valid first', first))).toEqual([
    withId('Valid first', first),
    withId('Valid second', second),
  ]);
  await expect.element(justImported(studio)).not.toHaveTextContent('broken.studio.json');
});

test('Just imported links each new chart by id beside a same-title original, and filters to them', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const original = await idOf(SAMPLE_TITLE);
  await importTitles(studio, [SAMPLE_TITLE, 'Imported two']);

  const restored = await idOf(SAMPLE_TITLE, [original]);
  const two = await idOf('Imported two');
  const notice = justImported(studio);
  expect(await linkNames(notice, withId(SAMPLE_TITLE, restored))).toEqual([
    withId(SAMPLE_TITLE, restored),
    withId('Imported two', two),
  ]);
  await expect
    .element(notice.getByRole('link', { name: withId(SAMPLE_TITLE, restored), exact: true }))
    .toHaveAttribute('href', editorHref(restored));
  await expect
    .element(notice.getByRole('link', { name: withId('Imported two', two), exact: true }))
    .toHaveAttribute('href', editorHref(two));
  await expect
    .element(
      listedCharts(studio).getByRole('link', {
        name: withId(SAMPLE_TITLE, original),
        exact: true,
      }),
    )
    .toHaveAttribute('href', editorHref(original));

  await notice.getByRole('button', { name: 'Show only these', exact: true }).click();
  await expect.element(studio.getByText('2 of 3 charts', { exact: true })).toBeVisible();
  expect((await linkNames(listedCharts(studio), 'Imported two')).sort()).toEqual(
    ['Imported two', withId(SAMPLE_TITLE, restored)].sort(),
  );

  await notice.getByRole('button', { name: 'Show all charts', exact: true }).click();
  await expect.element(studio.getByText('3 charts', { exact: true })).toBeVisible();
});

test('a large restore keeps its last keyboard link in a scrollable list above the filter', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const titles = Array.from({ length: 20 }, (_, i) => `Draft ${i + 1}`);
  await importTitles(studio, titles);
  const list = studio.getByRole('list', { name: 'Just imported charts', exact: true });
  const links = list.getByRole('link').elements();
  const area = list.element();
  expect(area.scrollHeight).toBeGreaterThan(area.clientHeight);
  const last = await idOf('Draft 20');
  expect(links.at(-1)?.getAttribute('href')).toBe(editorHref(last));
  (
    await list.getByRole('link', { name: withId('Draft 20', last), exact: true }).findElement()
  ).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.poll(() => location.hash).toBe(editorHref(last));
});

test('a second import replaces the Just imported links and ends the filter', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await importTitles(studio, ['First batch']);
  const firstBatch = await idOf('First batch');
  await justImported(studio).getByRole('button', { name: 'Show only these', exact: true }).click();
  await expect.element(studio.getByText('1 of 2 charts', { exact: true })).toBeVisible();

  await importTitles(studio, ['Second batch']);

  const secondBatch = await idOf('Second batch');
  expect(await linkNames(justImported(studio), withId('Second batch', secondBatch))).toEqual([
    withId('Second batch', secondBatch),
  ]);
  await expect.element(studio.getByText('3 charts', { exact: true })).toBeVisible();
  await expect
    .element(justImported(studio).getByRole('button', { name: 'Show only these', exact: true }))
    .toBeVisible();
  const marked = listedCharts(studio).getByRole('listitem').filter({ hasText: 'Just imported' });
  await expect
    .element(marked)
    .toHaveTextContent('Second batchLine chartJust importedNo projectDraftEdited just now');
  expect(marked.elements()).toHaveLength(1);
  expect(firstBatch).not.toBe(secondBatch);
});

test('deleting one imported chart leaves the title and link of the remaining chart in sync', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await importTitles(studio, ['First chart', 'Other chart']);
  const other = await idOf('Other chart');
  await studio.getByRole('button', { name: 'Actions for First chart', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(justImported(studio).getByText('Just imported 1 chart', { exact: true }))
    .toBeVisible();
  expect(await linkNames(justImported(studio), withId('Other chart', other))).toEqual([
    withId('Other chart', other),
  ]);
});

test('deleting the last filtered import returns to the original charts', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const original = await idOf(SAMPLE_TITLE);
  await importTitles(studio, ['Imported one']);
  await justImported(studio).getByRole('button', { name: 'Show only these', exact: true }).click();
  const link = listedCharts(studio).getByRole('link', { name: SAMPLE_TITLE, exact: true });
  await expect.element(link).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Actions for Imported one', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect.element(link).toHaveAttribute('href', editorHref(original));
  await expect.element(justImported(studio)).not.toBeInTheDocument();
});

test('dismissing Just imported ends its filter and its row markers', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await importTitles(studio, ['Imported one']);
  const notice = justImported(studio);
  await notice.getByRole('button', { name: 'Show only these', exact: true }).click();
  await expect.element(studio.getByText('1 of 2 charts', { exact: true })).toBeVisible();
  await expect.element(listedCharts(studio).getByText('Just imported')).toBeVisible();

  await notice.getByRole('button', { name: 'Dismiss notification', exact: true }).click();

  await expect.element(notice).not.toBeInTheDocument();
  await expect.element(studio.getByText('2 charts', { exact: true })).toBeVisible();
  await expect.element(listedCharts(studio).getByText('Just imported')).not.toBeInTheDocument();
});

test('a Just imported link follows a later title edit to the imported chart', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await importTitles(studio, ['Imported one']);
  const id = await idOf('Imported one');
  await studio.getByRole('button', { name: 'Actions for Imported one', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Edit chart title', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Edit chart title', exact: true });
  await dialog
    .getByRole('textbox', { name: 'Readers see this title', exact: true })
    .fill('Edited after import');
  await dialog.getByRole('button', { name: 'Save title', exact: true }).click();

  expect(await linkNames(justImported(studio), withId('Edited after import', id))).toEqual([
    withId('Edited after import', id),
  ]);
  await expect
    .element(justImported(studio).getByRole('link', { name: withId('Edited after import', id) }))
    .toHaveAttribute('href', editorHref(id));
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

test('Back up all carries project filing, and importing the backup files the copies in a new project', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const sample = await idOf(SAMPLE_TITLE);
  // The library has no project controls yet, so file the chart through the store the app uses.
  const { store } = await openStore();
  const schools = await store.projects.create({ name: 'Schools', note: 'Due Friday' });
  await store.projects.move(sample, schools.id);

  const downloads = captureBinaryDownloads();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  const bytes = await downloads[0].bytes;
  const entry = await sampleBackupName(studio);
  expect(JSON.parse(strFromU8(unzipSync(bytes)['projects.json']))).toEqual({
    format: 'openstudio-projects',
    version: 1,
    projects: [{ id: schools.id, name: 'Schools', note: 'Due Friday', archived: false }],
    assignments: { [entry]: schools.id },
  });

  const backup = new File([bytes.slice()], downloads[0].name, { type: 'application/zip' });
  await uploadProjects(studio, [backup]);
  const confirm = studio.getByRole('button', { name: 'Import copies', exact: true });
  await expect.element(confirm).toBeVisible();
  await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(confirm).not.toBeInTheDocument();
  expect((await store.list()).map(({ id }) => id)).toEqual([sample]);
  expect((await store.projects.list()).map(({ id }) => id)).toEqual([schools.id]);
  await uploadProjects(studio, [backup]);
  await confirm.click();
  await expect
    .element(justImported(studio).getByText('Just imported 1 chart', { exact: true }))
    .toBeVisible();
  const projects = await store.projects.list();
  const restored = projects.find(({ name }) => name === 'Schools (2)');
  const filing = (await store.list()).map(({ id, projectId }) => [id, projectId]).sort();
  expect([projects.map(({ name, note }) => [name, note]), filing]).toEqual([
    [
      ['Schools', 'Due Friday'],
      ['Schools (2)', 'Due Friday'],
    ],
    [
      [sample, schools.id],
      [await idOf(SAMPLE_TITLE, [sample]), restored?.id],
    ].sort(),
  ]);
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
