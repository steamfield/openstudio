/** Excel workbooks on the new-chart screen and in the import dialog, and the file size limit. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { expect, test } from 'vitest';
import { choose, openImport, type Studio } from '../../test/data-step';
import { expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';
import { type FixtureSheet, workbookFile } from '../../test/xlsx-fixture';

const SHEETS: FixtureSheet[] = [
  {
    name: '2023',
    rows: [
      ['Month', 'Sales'],
      ['Jan', 10],
      ['Feb', 20],
    ],
  },
  {
    name: '2024',
    rows: [
      ['Month', 'Sales'],
      ['Jan', 40],
      ['Feb', 50],
      ['Mar', 60],
    ],
  },
];

/** A line chart titled "Monthly sales" whose columns the workbook's sheets have too. */
const salesChart: ChartSpec = {
  mark: 'line',
  data: [
    { Month: 'Jan', Sales: 1 },
    { Month: 'Feb', Sales: 2 },
  ],
  encoding: {
    x: { field: 'Month', type: 'ordinal' },
    y: { field: 'Sales', type: 'quantitative' },
  },
  chrome: { title: 'Monthly sales' },
};

/** A CSV of exactly 7,200,000 bytes and 48,000 rows, over the 5 MB limit. */
function oversizedCsv(): File {
  const line = `${'x'.repeat(147)},1\n`;
  return new File([line.repeat(48_000)], 'big.csv', { type: 'text/csv' });
}

const OVERSIZED_SENTENCE =
  'This file is 7.2 MB and has about 48,000 rows. Studio accepts up to 5 MB and 20,000 rows.';

/** Drops `file` on the drop zone whose chooser button is named `chooser`, as a user's drop would. */
async function drop(studio: Studio, chooser: string, file: File) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const button = await studio.getByRole('button', { name: chooser, exact: true }).findElement();
  button.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
}

function sheetPicker(studio: Studio) {
  return studio.getByRole('dialog', { name: 'Which sheet?', exact: true });
}

/** Picks the sheet named `name` in the open picker and confirms. */
async function importSheet(studio: Studio, name: string) {
  const picker = sheetPicker(studio);
  await picker.getByText(name, { exact: true }).click();
  await expect.element(picker.getByRole('radio', { name, exact: true })).toBeChecked();
  await picker.getByRole('button', { name: /^Import/ }).click();
  await expect.element(picker).not.toBeInTheDocument();
}

test('a dropped one-sheet workbook creates a chart with typed numbers and dates', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await drop(
    studio,
    'Choose a file',
    workbookFile([
      {
        name: 'Budget',
        rows: [
          ['Region', 'Budget', 'Approved'],
          ['North', 1234.5, new Date(Date.UTC(2023, 2, 4))],
          ['South', 2000, new Date(Date.UTC(2023, 11, 31))],
        ],
      },
    ]),
  );
  await expectCell(studio, 'Region', 1, 'North');
  await expectCell(studio, 'Budget', 1, '1234.5');
  await expectCell(studio, 'Approved', 1, '2023-03-04');
  await expectCell(studio, 'Region', 2, 'South');
  await expectCell(studio, 'Budget', 2, '2000');
  await expectCell(studio, 'Approved', 2, '2023-12-31');
});

test('a two-sheet workbook asks "Which sheet?" with both names and imports the chosen one', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await drop(studio, 'Choose a file', workbookFile(SHEETS));

  const picker = sheetPicker(studio);
  const choices = picker.getByRole('radiogroup').getByRole('radio');
  await expect.element(choices.nth(0)).toHaveAccessibleName('2023');
  await expect.element(choices.nth(1)).toHaveAccessibleName('2024');
  await expect.element(choices.nth(2)).not.toBeInTheDocument();
  expect(location.hash).toBe('#/new');

  await importSheet(studio, '2024');
  await expectCell(studio, 'Month', 1, 'Jan');
  await expectCell(studio, 'Sales', 1, '40');
  await expectCell(studio, 'Month', 3, 'Mar');
  await expectCell(studio, 'Sales', 3, '60');
});

test('in the import dialog, Replace data keeps the design and takes the chosen sheet through the import', async () => {
  const studio = await renderStudio({ hash: '#/data', project: newProject(salesChart) });
  const chartId = location.hash.split('/')[2];
  const dialog = await openImport(studio);
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  await drop(studio, 'Choose a local file', workbookFile(SHEETS));

  await importSheet(studio, '2024');
  await dialog.getByRole('button', { name: 'Preview your data', exact: true }).click();

  await expect.element(dialog).not.toBeInTheDocument();
  await expectCell(studio, 'Sales', 1, '40');
  await expectCell(studio, 'Sales', 3, '60');
  expect(location.hash.split('/')[2]).toBe(chartId);
  await expect
    .element(studio.getByRole('button', { name: 'Monthly sales, document menu' }))
    .toBeVisible();
});

test.each([
  'Escape',
  'Cancel',
] as const)('dismissing "Which sheet?" with %s on the new-chart screen imports nothing', async (how) => {
  const studio = await renderStudio({ hash: '#/new' });
  await drop(studio, 'Choose a file', workbookFile(SHEETS));
  const picker = sheetPicker(studio);
  await expect.element(picker).toBeVisible();

  if (how === 'Escape') await studio.userEvent.keyboard('{Escape}');
  else await picker.getByRole('button', { name: 'Cancel', exact: true }).click();

  await expect.element(picker).not.toBeInTheDocument();
  expect(location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  location.hash = '#/';
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  await expect
    .poll(
      () =>
        studio.getByRole('list', { name: 'Charts', exact: true }).getByRole('listitem').elements()
          .length,
    )
    .toBe(1);
});

test.each([
  'Escape',
  'Cancel',
] as const)('dismissing "Which sheet?" with %s in the import dialog leaves it open with no file and no error', async (how) => {
  const studio = await renderStudio({ hash: '#/data', project: newProject(salesChart) });
  const dialog = await openImport(studio);
  await drop(studio, 'Choose a local file', workbookFile(SHEETS));
  const picker = sheetPicker(studio);
  await expect.element(picker).toBeVisible();

  if (how === 'Escape') await studio.userEvent.keyboard('{Escape}');
  else await picker.getByRole('button', { name: 'Cancel', exact: true }).click();

  await expect.element(picker).not.toBeInTheDocument();
  await expect.element(dialog).toBeVisible();
  await expect
    .element(dialog.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toHaveValue('');
  await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(dialog.getByRole('button', { name: 'Preview your data', exact: true }))
    .toBeDisabled();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expectCell(studio, 'Sales', 1, '1');
  await expectCell(studio, 'Sales', 2, '2');
});

test('a CSV over 5 MB dropped on the new-chart screen is refused with its size and row count', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await drop(studio, 'Choose a file', oversizedCsv());
  await expect
    .element(studio.getByRole('alert').getByText(OVERSIZED_SENTENCE, { exact: true }))
    .toBeVisible();
  expect(location.hash).toBe('#/new');
});

test('a CSV over 5 MB dropped in the import dialog is refused with its size and row count', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  await drop(studio, 'Choose a local file', oversizedCsv());
  await expect
    .element(dialog.getByRole('alert').getByText(OVERSIZED_SENTENCE, { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toHaveValue('');
});

test('the new-chart drop zone says it takes CSV, TSV, XLSX or JSON up to 5 MB and 20,000 rows', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await expect
    .element(
      studio.getByText('CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.', { exact: true }),
    )
    .toBeVisible();
});
