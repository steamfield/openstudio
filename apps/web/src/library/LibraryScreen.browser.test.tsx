/** Exercises the library against the real browser store. */

import { pendingTableProject } from '@openstudio/core/new-chart';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import {
  captureProjectDownload,
  documentMenu,
  documentTrigger,
  renameDocument,
  SAMPLE_TITLE,
} from '../test/document-menu';
import { failChartWrites, restoreChartWrites, seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';
import { editorHref, storedCharts, withId } from './chart-links.test-support';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const heading = { name: 'All charts', exact: true };

function pauseBrowserTransaction(mode: IDBTransactionMode, stores: string) {
  const completed = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const original = IDBTransaction.prototype.addEventListener;
  const listener = vi.spyOn(IDBTransaction.prototype, 'addEventListener');
  listener.mockImplementation(function (this: IDBTransaction, type, callback, options) {
    if (
      type !== 'complete' ||
      this.mode !== mode ||
      [...this.objectStoreNames].join(',') !== stores ||
      typeof callback !== 'function'
    ) {
      original.call(this, type, callback, options);
      return;
    }
    listener.mockRestore();
    original.call(
      this,
      type,
      (event) => {
        completed.resolve();
        void release.promise.then(() => callback.call(this, event));
      },
      options,
    );
  });
  onTestFinished(() => {
    listener.mockRestore();
    release.resolve();
  });
  return { completed: completed.promise, resume: release.resolve };
}

function chart(studio: Studio, title: string) {
  return studio
    .getByRole('list', { name: 'Charts', exact: true })
    .getByRole('link', { name: title, exact: true });
}

async function rowAction(studio: Studio, title: string, action: string) {
  await studio.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: action, exact: true }).click();
}

async function chartIds(): Promise<string[]> {
  return (await storedCharts()).map(({ id }) => id);
}

/** Duplicates the sample from its row and returns the original's and the open copy's ids. */
async function duplicateSample(studio: Studio) {
  const [original] = await chartIds();
  await rowAction(studio, SAMPLE_TITLE, 'Duplicate');
  await expect.element(documentTrigger(studio)).toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart' || route.id === original) throw new Error('Expected the copy open.');
  return { original, copy: route.id };
}

function chartLinkNames(studio: Studio) {
  return studio
    .getByRole('list', { name: 'Charts', exact: true })
    .getByRole('link')
    .elements()
    .map((link) => link.textContent);
}

async function editTitleDialog(studio: Studio, title: string) {
  await rowAction(studio, title, 'Edit chart title');
  const dialog = studio.getByRole('dialog', { name: 'Edit chart title', exact: true });
  return {
    dialog,
    field: dialog.getByRole('textbox', { name: 'Readers see this title', exact: true }),
    save: dialog.getByRole('button', { name: 'Save title', exact: true }),
  };
}

test('search narrows six charts to the one matching title', async () => {
  const titles = [
    'Annual Revenue',
    'Home Prices',
    'Monthly Rainfall',
    'Council votes',
    'Regional Sales',
  ];
  const types = ['column', 'bar', 'area', 'pie', 'line'] as const;
  const studio = await renderStudio({
    hash: '#/',
    charts: titles.map((title, index) => chartProject(types[index], { seed: index + 1, title })),
  });
  await expect.element(studio.getByText('6 charts', { exact: true })).toBeVisible();
  for (const title of [SAMPLE_TITLE, ...titles])
    await expect.element(chart(studio, title)).toBeVisible();
  await studio.getByRole('textbox', { name: 'Search charts', exact: true }).fill('  rAINfALL ');
  await expect.element(studio.getByText('1 of 6 charts', { exact: true })).toBeVisible();
  await expect.element(chart(studio, 'Monthly Rainfall')).toBeVisible();
  for (const title of [SAMPLE_TITLE, ...titles.filter((value) => value !== 'Monthly Rainfall')]) {
    await expect.element(chart(studio, title)).not.toBeInTheDocument();
  }
});

test('Duplicate opens a copy with a working name, and back in the library each is named by its id', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { original, copy } = await duplicateSample(studio);
  await expect.element(documentTrigger(studio)).toHaveTextContent(`${SAMPLE_TITLE} copy`);
  location.hash = '#/';

  const copyName = withId(`${SAMPLE_TITLE} copy`, copy);
  const originalName = withId(SAMPLE_TITLE, original);
  await expect.element(chart(studio, originalName)).toHaveAttribute('href', editorHref(original));
  await expect.element(chart(studio, copyName)).toHaveAttribute('href', editorHref(copy));
  expect(chartLinkNames(studio)).toEqual([copyName, originalName]);
  await expect
    .element(studio.getByRole('button', { name: `Actions for ${originalName}`, exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: `Actions for ${copyName}`, exact: true }))
    .toBeVisible();

  const notice = studio.getByRole('status').filter({ hasText: 'Just duplicated' });
  await expect
    .element(notice.getByRole('link', { name: copyName, exact: true }))
    .toHaveAttribute('href', editorHref(copy));
  const charts = studio.getByRole('list', { name: 'Charts', exact: true });
  const marked = charts.getByRole('listitem').filter({ hasText: 'Just duplicated' });
  await expect
    .element(marked)
    .toHaveTextContent(`${copyName}Line chartJust duplicatedNo projectDraftEdited just now`);
  expect(marked.elements()).toHaveLength(1);

  await notice.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await expect.element(notice).not.toBeInTheDocument();
  await expect.element(charts.getByText('Just duplicated')).not.toBeInTheDocument();
  await expect.element(chart(studio, copyName)).toBeVisible();
});

test('editing the copy leaves the original, and the just-duplicated link shows the new title', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { original, copy } = await duplicateSample(studio);
  await renameDocument(studio, 'Edited copy');
  await expect
    .element(studio.getByRole('banner').getByRole('status'))
    .toMatchTextContent(/^Saved$/);

  location.hash = '#/';
  await expect.element(chart(studio, 'Edited copy')).toHaveAttribute('href', editorHref(copy));
  await expect.element(chart(studio, SAMPLE_TITLE)).toHaveAttribute('href', editorHref(original));
  expect(chartLinkNames(studio)).toEqual(['Edited copy', SAMPLE_TITLE]);
  await expect
    .element(
      studio
        .getByRole('status')
        .filter({ hasText: 'Just duplicated' })
        .getByRole('link', { name: withId('Edited copy', copy), exact: true }),
    )
    .toHaveAttribute('href', editorHref(copy));
  await chart(studio, SAMPLE_TITLE).click();
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  await expect.element(preview.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect.element(preview.getByText('Edited copy', { exact: true })).not.toBeInTheDocument();
});

test('charts that already shared a title get distinct ids, and Copy link copies the full address', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: [chartProject('line', { title: SAMPLE_TITLE })],
  });
  const [newer, older] = await chartIds();
  await expect
    .element(chart(studio, withId(SAMPLE_TITLE, older)))
    .toHaveAttribute('href', editorHref(older));
  expect(chartLinkNames(studio)).toEqual([
    withId(SAMPLE_TITLE, newer),
    withId(SAMPLE_TITLE, older),
  ]);
  const page = location.href;
  // A query string can carry a sign-in code or key, so the copied address must leave it out.
  history.replaceState(history.state, '', `${location.pathname}?code=private${location.hash}`);
  onTestFinished(() => history.replaceState(history.state, '', page));

  await rowAction(studio, withId(SAMPLE_TITLE, older), 'Copy link');

  await expect
    .element(studio.getByRole('status').filter({ hasText: 'Copied the link' }))
    .toHaveTextContent(`Copied the link to ${withId(SAMPLE_TITLE, older)}.`);
  expect(await navigator.clipboard.readText()).toBe(
    `${location.origin}${location.pathname}${editorHref(older)}`,
  );
});

test('Edit chart title updates the title in the chart row and in the editor', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { field, save } = await editTitleDialog(studio, SAMPLE_TITLE);
  await expect.element(field).toHaveValue(SAMPLE_TITLE);
  await expect.element(field).toHaveFocus();
  const input = field.element() as HTMLInputElement;
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, SAMPLE_TITLE.length]);
  await field.fill('Revenue by company');
  await save.click();
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();
  await chart(studio, 'Revenue by company').click();
  await expect.element(documentMenu(studio, 'Revenue by company')).toBeVisible();
});

test('a title saved blank is listed as untitled and stays blank when the dialog reopens', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const first = await editTitleDialog(studio, SAMPLE_TITLE);
  await first.field.clear();
  await first.save.click();
  await expect.element(chart(studio, 'Untitled chart')).toBeVisible();
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();

  const reopened = await editTitleDialog(studio, 'Untitled chart');
  await expect.element(reopened.field).toHaveValue('');
});

test('a failed title save keeps the typed title so the author can retry', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const newTitle = 'Revenue by company';
  const { dialog, field: name, save: rename } = await editTitleDialog(studio, SAMPLE_TITLE);
  await name.fill(newTitle);
  failChartWrites();
  await rename.click();
  await expect
    .element(dialog.getByRole('alert'))
    .toMatchTextContent(
      /^Could not save the chart title\. This browser is out of space; download a project or delete charts\.$/,
    );
  await expect.element(name).toHaveValue(newTitle);
  restoreChartWrites();
  await name.click();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(chart(studio, newTitle)).toBeVisible();
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();
});

test('Delete hides a chart and Undo restores it', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
});

test('a damaged row explains the problem and downloads the original text', async () => {
  const studio = await renderStudio();
  const raw = '  { unreadable original draft\n';
  await seedDamagedChart(raw);
  location.hash = '#/';
  await expect.element(studio.getByText('Damaged chart', { exact: true })).toBeVisible();
  await expect
    .element(
      studio.getByText("This chart's file is damaged and cannot be opened here.", { exact: true }),
    )
    .toBeVisible();
  await expect.element(chart(studio, 'Damaged chart')).not.toBeInTheDocument();
  const downloads = captureProjectDownload();
  await studio.getByRole('button', { name: 'Download raw file', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  expect(await downloads[0].text).toBe(raw);
});

test.each([
  {
    row: 'Q3: Revenue / Costs?',
    chrome: { title: 'Q3: Revenue / Costs?' },
    file: 'q3-revenue-costs.studio.json',
  },
  { row: 'Untitled chart', chrome: {}, file: 'untitled-chart.studio.json' },
])('Download project on the $row row saves its stored text as $file', async (example) => {
  const studio = await renderStudio({
    hash: '#/',
    project: newProject({ ...revenueSpec, chrome: example.chrome }),
  });
  const files = captureProjectDownload();
  await rowAction(studio, example.row, 'Download project');
  await expect.poll(() => files.map(({ name }) => name)).toEqual([example.file]);
  const { store } = await openStore();
  const [stored] = await store.list();
  expect(await files[0].text).toBe((await store.get(stored.id))?.body);
});

test('an unknown chart id returns to the library with an explanation', async () => {
  const studio = await renderStudio({ hash: '#/chart/unknown/data' });
  await expect.element(studio.getByRole('heading', heading)).toBeVisible();
  await expect
    .element(studio.getByText('That chart is not in this browser.', { exact: true }))
    .toBeVisible();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect.poll(() => location.hash).toBe('#/');
});

test('a deletion finishing after navigation can still be undone', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  const deletion = pauseBrowserTransaction('readwrite', 'meta');
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await deletion.completed;
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Your data' })).toBeVisible();
  deletion.resume();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
});

test('a download in progress does not swallow a title edit', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const download = pauseBrowserTransaction('readonly', 'bodies,catalogue,meta');
  const files = captureProjectDownload();
  await rowAction(studio, SAMPLE_TITLE, 'Download project');
  await download.completed;
  const { field, save } = await editTitleDialog(studio, SAMPLE_TITLE);
  await field.fill('Revenue renamed during a download');
  await save.click();
  await expect.element(chart(studio, 'Revenue renamed during a download')).toBeVisible();
  download.resume();
  await expect.poll(() => files.length).toBe(1);
});

test('a purged deletion no longer offers Undo when revisiting its library entry', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await expect.element(undo).toBeVisible();
  await studio.getByRole('link', { name: 'Trash', exact: true }).click();
  await expect.element(studio.getByRole('heading', { name: 'Trash', exact: true })).toBeVisible();
  const { store } = await openStore();
  await store.purge(Date.now() + 1);
  history.back();
  await expect.element(studio.getByText('Make your first chart', { exact: true })).toBeVisible();
  await expect.poll(() => history.state?.undoChartId).toBeUndefined();
  await expect.element(undo).not.toBeInTheDocument();
  await expect
    .element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true }))
    .not.toBeInTheDocument();
});

test('a failed first library read does not report an empty library', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementationOnce(() => {
    throw new DOMException('Could not read the library', 'UnknownError');
  });
  onTestFinished(() => read.mockRestore());
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const failure = studio.getByRole('alert');
  await expect
    .element(failure)
    .toHaveTextContent(
      'Could not load your chartsChart storage is not working. Reload the page and try again.Try again',
    );
  await expect
    .element(studio.getByText('Make your first chart', { exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
});

test('a download of a chart removed in another tab says it is gone, without the chart id', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [stored] = await store.list();
  if (!stored) throw new Error('Expected the seeded chart in the library.');
  await store.delete(stored.id, Date.now());
  const files = captureProjectDownload();

  await rowAction(studio, SAMPLE_TITLE, 'Download project');

  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not download the chart. This chart is no longer in this browser. Refresh the list.',
    );
  expect(files).toEqual([]);
});

test.each([undefined, 'local'] as const)(
  'a chart waiting for data says so on its row and a chart with data does not (%s)',
  async (store) => {
    const studio = await renderStudio({
      store,
      hash: '#/',
      charts: [pendingTableProject('HUD Fair Market Rents')],
      project: chartProject('bar', { title: 'Rent by state' }),
    });
    const rows = studio.getByRole('main').getByRole('listitem');
    const pending = rows.filter({ hasText: 'HUD Fair Market Rents' });
    await expect.element(pending.getByText('Waiting for data', { exact: true })).toBeVisible();
    const filled = rows.filter({ hasText: 'Rent by state' });
    await expect.element(filled.getByRole('link', { name: 'Rent by state' })).toBeVisible();
    await expect
      .element(filled.getByText('Waiting for data', { exact: true }))
      .not.toBeInTheDocument();
  },
);

test('a search by notes explains why the chart matched', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: [chartProject('line', { title: 'Transit' })],
  });
  await studio.getByRole('textbox', { name: 'Search charts', exact: true }).fill('fiscal-year');
  await expect.poll(() => chartLinkNames(studio)).toEqual([SAMPLE_TITLE]);
  await expect
    .element(
      studio.getByText('Notes: Rounded example data; fiscal-year reporting periods differ.', {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('a row deletion replaces the previous selection Undo and restores only the row', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: [chartProject('line', { title: 'Transit' })],
  });
  const box = studio.getByRole('checkbox', { name: 'Select Transit', exact: true });
  (await box.findElement()).focus();
  await studio.userEvent.keyboard('[Space]');
  await studio.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.element(chart(studio, 'Transit')).not.toBeInTheDocument();
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect.element(chart(studio, 'Transit')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
});
