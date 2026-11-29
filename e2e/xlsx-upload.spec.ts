import { expect, test } from '@playwright/test';
import { workbookBytes } from '../src/test/xlsx-fixture';
import { cell, expectCell } from './support/grid';

/**
 * Boundary: a real file chooser upload on the built app, under the base path CI serves it from,
 * which loads the lazy Excel reader chunk. Vitest browser mode cannot see either: it drops a
 * File on the source modules, with no chunk to load and no base path.
 *
 * The workbook is built from the fixture builder at test time, so no binary file is committed.
 */

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test('choosing a workbook through "Choose a file" opens the Data step with its rows', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'studio-desktop', 'Runs on desktop only');
  const budget = workbookBytes([
    {
      name: 'Budget',
      rows: [
        ['Region', 'Budget', 'Approved'],
        ['North', 1234.5, new Date(Date.UTC(2023, 2, 4))],
        ['South', 2000, new Date(Date.UTC(2023, 11, 31))],
      ],
    },
  ]);
  await page.goto('./#/new');
  await expect(
    page.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }),
  ).toBeAttached();

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'budget.xlsx', mimeType: XLSX_TYPE, buffer: Buffer.from(budget) });

  await expect(page).toHaveURL(/#\/chart\/[^/]+\/data$/);
  await expectCell(page, 'Region', 1, 'North');
  await expectCell(page, 'Budget', 1, '1234.5');
  await expectCell(page, 'Approved', 1, '2023-03-04');
  await expectCell(page, 'Region', 2, 'South');
  await expectCell(page, 'Budget', 2, '2000');
  await expectCell(page, 'Approved', 2, '2023-12-31');
  await expect(cell(page, 'Region', 3)).toHaveCount(0);
});
