/**
 * The Data grid in the built app: find a cell by its column and row number, edit it the way an
 * author does, and check what it shows. Cells are `gridcell`s named "<column>, row <n>" in the
 * grid named "Data editor"; double click opens a text field of the same name and Enter commits.
 * The grid renders only the rows near its viewport, so editing and checking scroll the row in
 * first.
 */

import { expect, type Locator, type Page } from '@playwright/test';

/** Anything to search in: the page, a region, or the grid itself. */
type Scope = Page | Locator;

/** The Data editor grid in `scope`, never the chart preview's table. */
function dataGrid(scope: Scope): Locator {
  return scope.getByRole('grid', { name: 'Data editor', exact: true });
}

/**
 * The cell for `column` in row `row` (counted from 1, as the grid numbers rows).
 * @throws Never; the locator finds nothing until the row is rendered.
 */
export function cell(scope: Scope, column: string, row: number): Locator {
  return dataGrid(scope).getByRole('gridcell', { name: `${column}, row ${row}`, exact: true });
}

/**
 * Scrolls the grid so row `row` is rendered, when it is not already, from the height of a
 * rendered cell.
 * @throws When the grid has no rendered cell to measure or the row never renders.
 */
async function showRow(scope: Scope, column: string, row: number): Promise<void> {
  const grid = dataGrid(scope);
  await expect(grid).toBeVisible();
  if ((await cell(scope, column, row).count()) > 0) return;
  await grid.evaluate((element, index) => {
    const rendered = element.querySelector<HTMLElement>('[role="gridcell"]');
    if (!rendered) throw new Error('The Data editor grid has no rows to scroll through.');
    element.scrollTop = index * rendered.getBoundingClientRect().height;
  }, row - 1);
  await expect(cell(scope, column, row)).toBeVisible();
}

/**
 * Edits the cell: double click, replace its text with `text`, Enter. Waits for the editor to
 * close, whether the edit was applied or refused.
 * @throws When the cell or its editor does not appear.
 */
export async function editCell(
  scope: Scope,
  column: string,
  row: number,
  text: string,
): Promise<void> {
  await showRow(scope, column, row);
  await cell(scope, column, row).dblclick();
  const editor = dataGrid(scope).getByRole('textbox', {
    name: `${column}, row ${row}`,
    exact: true,
  });
  await editor.fill(text);
  await editor.press('Enter');
  await expect(editor).toHaveCount(0);
}

/**
 * Checks that the cell shows exactly `text`, as written in its column's format.
 * @throws When the cell does not show it in time.
 */
export async function expectCell(
  scope: Scope,
  column: string,
  row: number,
  text: string,
): Promise<void> {
  await showRow(scope, column, row);
  await expect(cell(scope, column, row)).toHaveText(text);
}
