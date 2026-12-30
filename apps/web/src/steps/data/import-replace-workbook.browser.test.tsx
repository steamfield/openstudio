/**
 * Replacing data with a workbook in the import dialog: the chosen sheet's columns are matched to
 * the existing fields before the import, as they are for pasted text.
 */

import type { StudioProject } from '@openstudio/core/project';
import { run } from '@openstudio/core/test/fixtures/operation-assertions';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { choose, downloadProject, openImport, type Studio, select } from '../../test/data-step';
import { renderStudio } from '../../test/studio';
import { workbookFile } from '../../test/xlsx-fixture';

type Row = Record<string, unknown>;

/** A pasted table drawn as Lines of Rate by Year. */
function linesOfRate(): StudioProject {
  const table = pastedProject(
    dataTable([
      { Year: '2019', Rate: '3.5' },
      { Year: '2020', Rate: '6.1' },
    ]),
  );
  const charted = run(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Year'], values: ['Rate'] },
  });
  if (!charted.ok) throw new Error(charted.message);
  return charted.project;
}

/** Drops `file` on the import dialog's drop zone, as a user's drop would. */
async function dropFile(studio: Studio, file: File) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const button = await studio
    .getByRole('button', { name: 'Choose a local file', exact: true })
    .findElement();
  button.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
  );
}

test('replacing with a workbook whose heading differs maps Rate to it and keeps the chart on Rate', async () => {
  const studio = await renderStudio({ hash: '#/data', project: linesOfRate() });
  const dialog = await openImport(studio);
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  await dropFile(
    studio,
    workbookFile([
      {
        name: 'Rates',
        rows: [
          ['Year', 'Unemployment rate'],
          [2021, 4.2],
          [2022, 3.9],
        ],
      },
    ]),
  );

  const mapping = dialog.getByRole('group', { name: 'Match replacement columns' });
  await expect.element(mapping).toBeVisible();
  await choose(studio, 'Rate', 'Unemployment rate', mapping);
  await expect
    .element(mapping.getByText('Use Unemployment rate for Rate', { exact: true }))
    .toBeVisible();
  await expect.element(mapping.getByRole('radio', { name: 'Keep Rate' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(studio.getByText('2 rows, 2 columns', { exact: true })).toBeVisible();

  const saved = await downloadProject(studio);
  expect(saved.source.map(({ Year, Rate }: Row) => [Year, Rate])).toEqual([
    ['2021', 4.2],
    ['2022', 3.9],
  ]);
  expect(saved.spec.encoding).toMatchObject({ x: { field: 'Year' }, y: { field: 'Rate' } });
  expect(saved.spec.data.map(({ Year, Rate }: Row) => [Year, Rate])).toEqual([
    ['2021', 4.2],
    ['2022', 3.9],
  ]);
});

const HELD_CAPTION = 'Sheet “Rates” from rates.xlsx';

/**
 * Opens the import dialog on the Rate chart, chooses "Replace data", drops a two-sheet workbook
 * and picks its "Rates" sheet, so the dialog holds that sheet.
 */
async function holdRatesSheet() {
  const studio = await renderStudio({ hash: '#/data', project: linesOfRate() });
  const dialog = await openImport(studio);
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  await dropFile(
    studio,
    workbookFile(
      [
        { name: 'Notes', rows: [['Note'], ['Unrelated']] },
        {
          name: 'Rates',
          rows: [
            ['Year', 'Unemployment rate'],
            [2021, 4.2],
          ],
        },
      ],
      'rates.xlsx',
    ),
  );
  const picker = studio.getByRole('dialog', { name: 'Which sheet?', exact: true });
  await picker.getByText('Rates', { exact: true }).click();
  await picker.getByRole('button', { name: /^Import/ }).click();
  await expect.element(picker).not.toBeInTheDocument();
  await expect.element(dialog.getByText(HELD_CAPTION, { exact: true })).toBeVisible();
  return { studio, dialog };
}

type Dialog = Awaited<ReturnType<typeof holdRatesSheet>>['dialog'];

/** The columns the "Rate" field of the replacement mapping offers, in order. */
async function rateOptions(studio: Studio, dialog: Dialog): Promise<string[]> {
  const mapping = dialog.getByRole('group', { name: 'Match replacement columns' });
  await select(mapping, 'Rate').click();
  const listbox = studio.getByRole('listbox');
  await expect.poll(() => listbox.getByRole('option').elements().length).toBeGreaterThan(0);
  const options = listbox
    .getByRole('option')
    .elements()
    .map((option) => option.textContent ?? '');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(listbox).not.toBeInTheDocument();
  return options;
}

/** Asserts the dialog holds nothing: no caption, no mapping, and nothing to preview. */
async function expectNothingHeld(dialog: Dialog) {
  await expect.element(dialog.getByText(HELD_CAPTION, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(dialog.getByRole('group', { name: 'Match replacement columns' }))
    .not.toBeInTheDocument();
  await expect
    .element(dialog.getByRole('button', { name: 'Replace data', exact: true }))
    .toBeDisabled();
}

test('typing text drops the held sheet and matches the pasted columns', async () => {
  const { studio, dialog } = await holdRatesSheet();
  expect(await rateOptions(studio, dialog)).toEqual(['Year', 'Unemployment rate']);

  await dialog
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('Year,Rate,Score\n2021,4.2,9');

  await expect.element(dialog.getByText(HELD_CAPTION, { exact: true })).not.toBeInTheDocument();
  expect(await rateOptions(studio, dialog)).toEqual(['Year', 'Rate', 'Score']);
});

test('switching the action to a new chart and back leaves nothing held', async () => {
  const { studio, dialog } = await holdRatesSheet();
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  await expectNothingHeld(dialog);
});

test('closing the dialog and opening it again leaves nothing held', async () => {
  const { studio, dialog } = await holdRatesSheet();
  await dialog.getByRole('button', { name: 'Close Start with your data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();

  const reopened = await openImport(studio);
  await choose(studio, 'Import action', 'Replace data · keep this design', reopened);
  await expectNothingHeld(reopened);
});

test('Clear drops the held sheet', async () => {
  const { dialog } = await holdRatesSheet();
  await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
  await expectNothingHeld(dialog);
});

test('a refused workbook clears the previous sheet and its ready replacement', async () => {
  const { studio, dialog } = await holdRatesSheet();
  const fields = dialog.getByRole('group', { name: 'Match replacement columns' });
  await choose(studio, 'Rate', 'Unemployment rate', fields);
  await expect
    .element(dialog.getByRole('button', { name: 'Replace data', exact: true }))
    .toBeEnabled();
  await dropFile(
    studio,
    workbookFile([
      {
        name: 'Broken',
        rows: [
          ['Rate', 'Rate'],
          [1, 2],
        ],
      },
    ]),
  );
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('Row 1 is the header. Columns 1 and 2 are both called Rate.');
  await expectNothingHeld(dialog);
});
