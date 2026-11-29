/**
 * Replacing data with a workbook in the import dialog: the chosen sheet's columns are matched to
 * the existing fields before the import, as they are for pasted text.
 */

import { expect, test } from 'vitest';
import { importDelimited } from '../../core/document';
import { tableProject } from '../../core/new-chart';
import type { StudioProject } from '../../core/project';
import { choose, downloadProject, openImport, type Studio } from '../../test/data-step';
import { run } from '../../test/fixtures/operation-assertions';
import { renderStudio } from '../../test/studio';
import { workbookFile } from '../../test/xlsx-fixture';

type Row = Record<string, unknown>;

/** A pasted table drawn as Lines of Rate by Year. */
function linesOfRate(): StudioProject {
  let id = 0;
  const table = tableProject(importDelimited('Year,Rate\n2019,3.5\n2020,6.1', () => String(++id)));
  const charted = run(table, 'chartType.compose', {
    type: 'line',
    roles: { x: 'Year', y: 'Rate', series: '', end: '' },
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
  await dialog.getByRole('button', { name: 'Preview your data', exact: true }).click();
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
