/** Exercises the library and new-chart routes against the real browser store. */

import { expect, onTestFinished, test, vi } from 'vitest';
import {
  captureProjectDownload,
  renameDocument,
  SAMPLE_TITLE,
} from '../editor/document-menu.browser';
import { openStore } from '../store/open-store';
import { titledChart } from '../test/chart-fixtures';
import { failChartWrites, restoreChartWrites, seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const heading = { name: 'Charts', exact: true };

async function dropImport(studio: Studio, file: File) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const chooser = await studio
    .getByRole('button', { name: 'Choose a file', exact: true })
    .findElement();
  chooser.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
}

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
  return studio.getByRole('link', { name: title, exact: true });
}

async function rowAction(studio: Studio, title: string, action: string) {
  await studio.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: action, exact: true }).click();
}

test('search narrows six charts to the one matching title', async () => {
  const titles = [
    'Annual Revenue',
    'Home Prices',
    'Monthly Rainfall',
    'Council votes',
    'Regional Sales',
  ];
  const studio = await renderStudio({ hash: '#/', charts: titles.map(titledChart) });
  await expect.element(studio.getByText('6 charts', { exact: true })).toBeVisible();
  for (const title of [SAMPLE_TITLE, ...titles])
    await expect.element(chart(studio, title)).toBeVisible();
  await studio.getByRole('textbox', { name: 'Search by title', exact: true }).fill('  rAINfALL ');
  await expect.element(studio.getByText('1 chart', { exact: true })).toBeVisible();
  await expect.element(chart(studio, 'Monthly Rainfall')).toBeVisible();
  for (const title of [SAMPLE_TITLE, ...titles.filter((value) => value !== 'Monthly Rainfall')]) {
    await expect.element(chart(studio, title)).not.toBeInTheDocument();
  }
});

test('Duplicate opens the copy and editing it leaves the original intact', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const copy = `Copy of ${SAMPLE_TITLE}`;
  await rowAction(studio, SAMPLE_TITLE, 'Duplicate');
  await expect
    .element(studio.getByRole('button', { name: `${copy}, document menu` }))
    .toBeVisible();
  await renameDocument(studio, 'Edited copy');
  await expect
    .element(studio.getByRole('banner').getByRole('status'))
    .toMatchTextContent(/^Saved$/);

  location.hash = '#/';
  await expect.element(chart(studio, 'Edited copy')).toBeVisible();
  await expect.element(chart(studio, copy)).not.toBeInTheDocument();
  await chart(studio, SAMPLE_TITLE).click();
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  await expect.element(preview.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect.element(preview.getByText('Edited copy', { exact: true })).not.toBeInTheDocument();
});

test('Rename updates the title in the chart row and in the editor', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await rowAction(studio, SAMPLE_TITLE, 'Rename');
  const dialog = studio.getByRole('dialog', { name: /Rename/ });
  const title = dialog.getByRole('textbox');
  await expect.element(title).toHaveValue(SAMPLE_TITLE);
  await title.fill('Revenue by company');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();
  await chart(studio, 'Revenue by company').click();
  await expect
    .element(studio.getByRole('button', { name: 'Revenue by company, document menu' }))
    .toBeVisible();
});

test('a failed rename keeps the typed name so the author can retry', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const newTitle = 'Revenue by company';
  await rowAction(studio, SAMPLE_TITLE, 'Rename');
  const dialog = studio.getByRole('dialog', { name: 'Rename chart', exact: true });
  const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
  const rename = dialog.getByRole('button', { name: 'Rename', exact: true });
  await name.fill(newTitle);
  failChartWrites();
  await rename.click();
  await expect
    .element(dialog.getByRole('alert'))
    .toMatchTextContent(/^Could not rename the chart\. This browser is out of space\.$/);
  await expect.element(name).toHaveValue(newTitle);
  restoreChartWrites();
  await rename.click();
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

test('an unknown chart id returns to the library with an explanation', async () => {
  const studio = await renderStudio({ hash: '#/chart/unknown/data' });
  await expect.element(studio.getByRole('heading', heading)).toBeVisible();
  await expect
    .element(studio.getByText('That chart is not in this browser.', { exact: true }))
    .toBeVisible();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect.poll(() => location.hash).toBe('#/');
});

test('New chart opens the new-chart screen', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toBeVisible();
});

test('a deletion finishing after navigation can still be undone', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  const deletion = pauseBrowserTransaction('readwrite', 'meta');
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await deletion.completed;
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Or paste data' })).toBeVisible();
  deletion.resume();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
});

test('a download in progress does not swallow a rename', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const download = pauseBrowserTransaction('readonly', 'bodies,meta');
  const files = captureProjectDownload();
  await rowAction(studio, SAMPLE_TITLE, 'Download project');
  await download.completed;
  await rowAction(studio, SAMPLE_TITLE, 'Rename');
  const dialog = studio.getByRole('dialog', { name: 'Rename chart', exact: true });
  await dialog
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Revenue renamed during a download');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect.element(chart(studio, 'Revenue renamed during a download')).toBeVisible();
  download.resume();
  await expect.poll(() => files.length).toBe(1);
});

test('a purged deletion no longer offers Undo when revisiting its library entry', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await expect.element(undo).toBeVisible();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Or paste data' })).toBeVisible();
  const { store } = await openStore();
  await store.purge(Date.now() + 1);
  history.back();
  await expect.element(studio.getByText('No charts yet', { exact: true })).toBeVisible();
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
  await expect
    .element(
      studio
        .getByRole('alert')
        .getByText(
          'Could not load the chart library. This browser could not access the chart library.',
          { exact: true },
        ),
    )
    .toBeVisible();
  await expect.element(studio.getByText('No charts yet', { exact: true })).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
});

test('a dropped CSV with braces in its heading opens as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await dropImport(
    studio,
    new File(['{group},value\nJapan,84.7'], 'data.csv', { type: 'text/csv' }),
  );
  await expect
    .element(studio.getByRole('textbox', { name: '{group}, row 1', exact: true }))
    .toHaveValue('Japan');
  await expect
    .element(studio.getByRole('textbox', { name: 'value, row 1', exact: true }))
    .toHaveValue('84.7');
});

test('a dropped JSON file containing CSV is refused as invalid JSON', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await dropImport(
    studio,
    new File(['place,value\nJapan,84.7'], 'data.json', { type: 'application/json' }),
  );
  await expect
    .element(
      studio
        .getByRole('alert')
        .getByText('This file is not valid JSON. Check the file and try again.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('textbox', { name: 'Or paste data' })).toBeVisible();
});

test('a held file read cannot take over a new form after leaving and returning', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = Promise.withResolvers<string>();
  const text = vi.spyOn(File.prototype, 'text').mockImplementationOnce(() => read.promise);
  onTestFinished(() => text.mockRestore());
  await dropImport(studio, new File([''], 'earlier.csv', { type: 'text/csv' }));
  await expect.poll(() => text.mock.calls.length).toBe(1);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  const fresh = studio.getByRole('textbox', { name: 'Or paste data', exact: true });
  await fresh.fill('country,value\nJapan,84.7');
  read.resolve('country,value\nDiscarded,12.5');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'country, row 1', exact: true }))
    .toHaveValue('Japan');
  location.hash = '#/';
  await expect.element(studio.getByText('2 charts', { exact: true })).toBeVisible();
  expect(chart(studio, 'Untitled chart').elements()).toHaveLength(1);
});

test('the file chooser is disabled while a file import is pending', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = Promise.withResolvers<string>();
  const text = vi.spyOn(File.prototype, 'text').mockImplementationOnce(() => read.promise);
  onTestFinished(() => {
    text.mockRestore();
    read.resolve('');
  });
  await dropImport(studio, new File([''], 'pending.csv', { type: 'text/csv' }));
  await expect.poll(() => text.mock.calls.length).toBe(1);
  await expect
    .element(studio.getByRole('button', { name: 'Choose a file', exact: true }))
    .toBeDisabled();
});
