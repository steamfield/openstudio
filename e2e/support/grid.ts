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
 * Scrolls the grid so the cell for `column` in row `row` is in view and takes a pointer press:
 * down to the row from the height of a rendered cell, then right a half view at a time until the
 * cell renders (the grid renders only the rows and columns in view), then the cell into full
 * view. It then waits for the scroll to settle, since React Aria ignores presses while the grid
 * scrolls and a press on a half-shown cell would make Playwright scroll it again.
 * @throws When the grid has no rendered cell to measure or the cell never renders.
 */
async function showRow(scope: Scope, column: string, row: number): Promise<void> {
  const grid = dataGrid(scope);
  const target = cell(scope, column, row);
  await expect(grid).toBeVisible();
  if ((await target.count()) === 0) {
    await grid.evaluate((element, index) => {
      const rendered = element.querySelector<HTMLElement>('[role="gridcell"]');
      if (!rendered) throw new Error('The Data editor grid has no rows to scroll through.');
      element.scrollTop = index * rendered.getBoundingClientRect().height;
      element.scrollLeft = 0;
    }, row - 1);
    await expect(async () => {
      if ((await target.count()) > 0) return;
      await grid.evaluate((element) => {
        element.scrollLeft += element.clientWidth / 2;
      });
      throw new Error(`${column}, row ${row} is not rendered yet.`);
    }).toPass({ intervals: [100], timeout: 10_000 });
  }
  await target.evaluate((element) => element.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return hit !== null && element.contains(hit);
      }),
    )
    .toBe(true);
}

/**
 * Presses the shown cell `clickCount` times at its center with the mouse. `showRow` has already
 * checked that a press there reaches the cell; a locator click would scroll the half-settled grid
 * again before pressing, and React Aria ignores presses while the grid scrolls.
 * @throws When the cell is not rendered.
 */
async function pressCell(scope: Scope, column: string, row: number, clickCount: number) {
  const box = await cell(scope, column, row).boundingBox();
  if (!box) throw new Error(`${column}, row ${row} is not rendered.`);
  const page = 'mouse' in scope ? scope : scope.page();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount });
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
  const editor = dataGrid(scope).getByRole('textbox', {
    name: `${column}, row ${row}`,
    exact: true,
  });
  // React Aria ignores presses until the grid has finished scrolling, which WebKit can report
  // late, so the double click repeats until the editor opens.
  await expect(async () => {
    if ((await editor.count()) === 0) await pressCell(scope, column, row, 2);
    await expect(editor).toBeVisible({ timeout: 1_000 });
  }).toPass({ intervals: [200], timeout: 10_000 });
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
