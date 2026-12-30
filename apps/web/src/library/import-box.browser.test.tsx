import { chartProject } from '@openstudio/core/test/generate/charts';
import { SAMPLE_TITLE } from '../test/document-menu';
/** Exercises text, chooser and whole-box file intake through the real new-chart page. */

import { parseProject, serializeProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import zipCodesUrl from '@openstudio/core/test/fixtures/spreadsheets/zip-codes.csv?url';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cdp } from 'vitest/browser';
import { parseAppRoute } from '../app/routes';
import { EXAMPLE_SEARCHES } from '../opendata/copy';
import { openStore } from '../store/open-store';
import { drag, fileTransfer as transfer } from '../test/drag';
import { expectCell } from '../test/grid';
import { renderStudio } from '../test/studio';
import { workbookFile } from '../test/xlsx-fixture';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const TITLE = 'Paste a table or drop a file';
const COPY = 'Paste spreadsheet cells or an OpenData chart here or anywhere on this page.';
const FOOT = 'Choose a fileCSVTSVXLSXJSONUp to 5 MB and 20,000 rowsCreate chart';

/** Drops a real file on the chooser, outside the text field. */
async function dropImport(studio: Studio, file: File) {
  await drag(
    studio.getByRole('button', { name: 'Choose a file', exact: true }),
    'drop',
    transfer(file),
  );
}

/** The complete source grid, including every column and every row. */
async function expectTable(studio: Studio, columns: string[], values: string[]) {
  const grid = studio.getByRole('grid', { name: 'Data editor', exact: true });
  await expect.element(grid).toBeVisible();
  expect(
    grid
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Row', ...columns]);
  expect(
    grid
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(values);
}
test('a dropped CSV with braces in its heading opens as a table', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await dropImport(
    studio,
    new File(['{group},value\nJapan,84.7'], 'data.csv', { type: 'text/csv' }),
  );
  await expectCell(studio, '{group}', 1, 'Japan');
  await expectCell(studio, 'value', 1, '84.7');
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
  await expect.element(studio.getByRole('textbox', { name: 'Your data' })).toBeVisible();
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

test('Create chart requires non-whitespace data and imports the complete field', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', { name: 'Your data' });
  const create = studio.getByRole('button', { name: 'Create chart', exact: true });
  await expect.element(create).toBeDisabled();
  await field.fill(' \n\t ');
  await expect.element(create).toBeDisabled();
  await field.fill('region,value\nWest,2\nEast,3');
  await expect.element(create).toBeEnabled();
  await create.click();
  await expectTable(studio, ['region', 'value'], ['West', '2', 'East', '3']);
});

test('JSON in Your data opens the whole project', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const project = chartProject('column', { title: SAMPLE_TITLE, refine: 0 });
  await studio.getByRole('textbox', { name: 'Your data' }).fill(serializeProject(project));
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(
      studio.getByRole('button', {
        name: `${SAMPLE_TITLE}, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route.');
  expect(location.hash).toBe(`#/chart/${route.id}/data`);
  const { store } = await openStore();
  const record = await store.get(route.id);
  if (!record) throw new Error('Expected an imported project.');
  const saved = parseProject(record.body);
  expect(saved).toEqual(project);
});

test('Choose a file imports real data selected through the native chooser', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const browser = cdp();
  let inputId: number | undefined;
  browser.on('Page.fileChooserOpened', ({ backendNodeId }) => {
    inputId = backendNodeId;
  });
  await browser.send('Page.enable');
  await browser.send('Page.setInterceptFileChooserDialog', { enabled: true });
  onTestFinished(async () => {
    await browser.send('Page.setInterceptFileChooserDialog', { enabled: false });
  });
  await studio.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await expect.poll(() => inputId).toBeDefined();
  await browser.send('DOM.setFileInputFiles', {
    backendNodeId: inputId,
    files: [new URL(zipCodesUrl, location.href).pathname.replace(/^\/@fs\//, '/')],
  });
  await expect.element(studio.getByRole('button', { name: /, document menu$/ })).toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chosen project route.');
  expect(location.hash).toBe(`#/chart/${route.id}/data`);
  await expectTable(
    studio,
    ['ZIPText, 3 of 6 look like numbers', 'City', 'Households'],
    [
      '02134',
      'Allston',
      '10842',
      '10001',
      'New York',
      '13190',
      '00501',
      'Holtsville',
      '1',
      '60614',
      'Chicago',
      '32107',
      '94103',
      'San Francisco',
      '16354',
      '07030',
      'Hoboken',
      '26811',
    ],
  );
});

test.each(['box', 'field'])(
  'a file dropped on the %s imports only the first file',
  async (target) => {
    const studio = await renderStudio({ hash: '#/new' });
    const box = studio.getByRole('group', { name: TITLE, exact: true });
    const destination = target === 'box' ? box : box.getByRole('textbox', { name: 'Your data' });
    await drag(
      destination,
      'drop',
      transfer(
        new File(['region,value\nWest,2\nEast,3'], 'first.csv', { type: 'text/csv' }),
        new File(['wrong\nDiscarded'], 'second.csv', { type: 'text/csv' }),
      ),
    );
    await expectTable(studio, ['region', 'value'], ['West', '2', 'East', '3']);
  },
);

test('a workbook asks for its sheet and imports all of the chosen sheet', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await dropImport(
    studio,
    workbookFile([
      { name: 'Old', rows: [['old'], ['Discarded']] },
      {
        name: 'Current',
        rows: [
          ['region', 'value'],
          ['West', 2],
          ['East', 3],
        ],
      },
    ]),
  );
  const picker = studio.getByRole('dialog', { name: 'Which sheet?' });
  await expect.element(picker.getByRole('radio', { name: 'Old', exact: true })).toBeChecked();
  await picker
    .getByRole('radiogroup', { name: 'Sheet' })
    .getByText('Current', { exact: true })
    .click();
  await picker.getByRole('button', { name: 'Import sheet', exact: true }).click();
  await expect.element(picker).not.toBeInTheDocument();
  await expectTable(studio, ['region', 'value'], ['West', '2', 'East', '3']);
});

test.each([
  {
    kind: 'over 5 MB',
    message: 'This file is 5.1 MB and has about 1 rows. Studio accepts up to 5 MB and 20,000 rows.',
  },
  { kind: 'unreadable', message: 'The file could not be read. Try choosing it again.' },
  { kind: 'wrong type', message: 'Choose a CSV, TSV, XLSX or JSON file.' },
])('a refused $kind file leaves Your data intact', async ({ kind, message }) => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', { name: 'Your data' });
  await field.fill('keep,value\nHere,12');
  if (kind === 'unreadable') {
    const read = vi
      .spyOn(File.prototype, 'text')
      .mockRejectedValueOnce(new DOMException('Cannot read', 'NotReadableError'));
    onTestFinished(() => read.mockRestore());
  }
  const file =
    kind === 'over 5 MB'
      ? new File(['x'.repeat(5_000_001)], 'large.csv', { type: 'text/csv' })
      : new File([''], kind === 'wrong type' ? 'image.png' : 'data.csv', {
          type: kind === 'wrong type' ? 'image/png' : 'text/csv',
        });
  await dropImport(studio, file);
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(`Could not create the chart${message}`);
  await expect.element(field).toHaveValue('keep,value\nHere,12');
  expect(location.hash).toBe('#/new');
});

test('file hover names nothing sent and leaving or dropping restores the full box text', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const box = studio.getByRole('group', { name: TITLE, exact: true });
  await expect.element(box).toHaveTextContent(`${TITLE}${COPY}${FOOT}`);
  const data = transfer(new File([''], 'secret.png', { type: 'image/png' }));
  await drag(box, 'dragenter', data);
  await expect.element(box).toHaveTextContent(`Drop to import${COPY}${FOOT}`);
  await expect
    .element(box.getByRole('heading', { name: TITLE, exact: true }))
    .not.toBeInTheDocument();
  await drag(box, 'dragleave', data);
  await expect.element(box).toHaveTextContent(`${TITLE}${COPY}${FOOT}`);
  await drag(box.getByRole('textbox', { name: 'Your data' }), 'dragenter', data);
  await expect.element(box).toHaveTextContent(`Drop to import${COPY}${FOOT}`);
  await drag(box, 'drop', data);
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Could not create the chartChoose a CSV, TSV, XLSX or JSON file.');
  await expect.element(box).toHaveTextContent(`${TITLE}${COPY}${FOOT}`);
});

test('a non-file drag or folder leaves the import box resting and preserves text', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const box = studio.getByRole('group', { name: TITLE, exact: true });
  const field = box.getByRole('textbox', { name: 'Your data' });
  await field.fill('keep,value\nHere,12');
  const data = new DataTransfer();
  data.setData('text/plain', 'a dragged link');
  await drag(box, 'dragenter', data);
  await expect.element(box).toHaveTextContent(`${TITLE}${COPY}keep,value Here,12${FOOT}`);
  await drag(box, 'drop', data);
  const folder = new DataTransfer();
  await drag(box, 'drop', folder);
  await expect.element(field).toHaveValue('keep,value\nHere,12');
  expect(location.hash).toBe('#/new');
});

test('pending creation disables the box, public data and every sample, including second presses', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const read = Promise.withResolvers<string>();
  const text = vi.spyOn(File.prototype, 'text').mockImplementationOnce(() => read.promise);
  onTestFinished(() => {
    text.mockRestore();
    read.resolve('');
  });
  await dropImport(studio, new File([''], 'pending.csv', { type: 'text/csv' }));
  await expect
    .element(studio.getByRole('button', { name: 'Creating chart', exact: true }))
    .toBeDisabled();
  for (const name of ['Your data', 'Search public data'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeDisabled();
  for (const name of [
    'Choose a file',
    'Search',
    ...EXAMPLE_SEARCHES,
    ...referencePatterns.map(({ title }) => title),
  ]) {
    await expect.element(studio.getByRole('button', { name, exact: true })).toBeDisabled();
  }
  await dropImport(studio, new File(['wrong\nDiscarded'], 'second.csv', { type: 'text/csv' }));
  const second = await studio
    .getByRole('button', { name: 'Change over time', exact: true })
    .findElement();
  if (!(second instanceof HTMLButtonElement)) throw new Error('Expected a sample button.');
  second.click();
  read.resolve('region,value\nWest,2\nEast,3');
  await expectTable(studio, ['region', 'value'], ['West', '2', 'East', '3']);
});

test('the keyboard drop target imports a pasted file', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const target = studio.getByRole('button', { name: 'DropZone', exact: true });
  const element = await target.findElement();
  element.focus();
  element.dispatchEvent(
    new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: transfer(
        new File(['region,value\nWest,2\nEast,3'], 'data.csv', { type: 'text/csv' }),
      ),
    }),
  );
  await expectTable(studio, ['region', 'value'], ['West', '2', 'East', '3']);
});

test('repairs duplicate and blank headings only after showing the affected columns', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', { name: 'Your data' });
  const csv = 'Place,Sales,,Sales,Sales 2\nEast,1,2,3,4';
  await field.fill(csv);
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect.element(field).toHaveValue(csv);
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not create the chartRow 1 is the header. Columns 2 and 4 are both called Sales. Column 3 has no heading.Use numbered headings',
    );
  await studio.getByRole('button', { name: 'Use numbered headings' }).click();
  await expectTable(
    studio,
    ['Place', 'Sales', 'Column 3', 'Sales 3', 'Sales 2'],
    ['East', '1', '2', '3', '4'],
  );
});

test('a title above the table offers the full header row and counts the skipped row', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const csv = 'Weekly sales\nPlace,Sales\nEast,4';
  await studio.getByRole('textbox', { name: 'Your data' }).fill(csv);
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not create the chartRow 1 is the header and has 1 column. Row 2 has 2 values.Use row 2 as headings and skip 1 row',
    );
  await expect.element(studio.getByRole('textbox', { name: 'Your data' })).toHaveValue(csv);
  await studio.getByRole('button', { name: 'Use row 2 as headings and skip 1 row' }).click();
  await expectTable(studio, ['Place', 'Sales'], ['East', '4']);
});
