/** How the Data step's Source and Prepared tables use the room the step has. */

import { expect, test } from 'vitest';
import {
  columnButton,
  goToStep,
  goToTab,
  importData,
  preparedGrid,
  type Studio,
  showData,
} from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const MANY_ROWS = [
  'region,count,value,note',
  ...Array.from({ length: 120 }, (_, i) => `R${i},${i % 20},${i * 3},n`),
].join('\n');

function sourceGrid(studio: Studio) {
  return studio.getByRole('grid', { name: 'Data editor', exact: true });
}

/** The Data step's padding under a table, `p-4`. */
const STEP_PADDING = 16;

/** How the step, the table and its header sit, in pixels, for one table. */
function measure(studio: Studio, table: HTMLElement) {
  const main = studio.getByRole('main').element();
  const header = table.querySelector<HTMLElement>('[role="columnheader"]');
  return {
    stepScrolls: main.scrollHeight > main.clientHeight,
    rowsScroll: table.scrollHeight > table.clientHeight,
    gapBelowTable: Math.round(
      main.getBoundingClientRect().bottom - table.getBoundingClientRect().bottom,
    ),
    headerTop:
      (header?.getBoundingClientRect().top ?? 0) -
      table.getBoundingClientRect().top -
      table.clientTop,
  };
}

async function expectFillsAndScrolls(studio: Studio, table: HTMLElement) {
  await expect
    .poll(() => measure(studio, table))
    .toEqual({ stepScrolls: false, rowsScroll: true, gapBelowTable: STEP_PADDING, headerTop: 0 });
  table.scrollTop = 600;
  await expect.poll(() => table.scrollTop).toBe(600);
  await expect
    .poll(() => measure(studio, table))
    .toEqual({ stepScrolls: false, rowsScroll: true, gapBelowTable: STEP_PADDING, headerTop: 0 });
}

test('the Source and Prepared tables fill the Data step and scroll their rows under a fixed header', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, MANY_ROWS);
  await expect.element(sourceGrid(studio)).toBeVisible();
  await expectFillsAndScrolls(studio, sourceGrid(studio).element() as HTMLElement);

  await showData(studio, 'Prepared data');
  await expect.element(preparedGrid(studio)).toBeVisible();
  await expectFillsAndScrolls(studio, preparedGrid(studio).element() as HTMLElement);
});

/** Each Source header cell's height and bottom edge, the row number corner first. */
function headerBoxes(studio: Studio) {
  const grid = sourceGrid(studio).element();
  const top = grid.getBoundingClientRect().top + grid.clientTop;
  return sourceGrid(studio)
    .getByRole('columnheader')
    .elements()
    .map((header) => {
      const box = header.getBoundingClientRect();
      return { height: box.height, bottom: box.bottom - top };
    });
}

test('every Source header cell, the corner included, shares one rule, and the row grows only for a line under a name', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, MANY_ROWS);
  // A large import starts as a table, which displays note. Choose a chart that leaves note
  // unused before hiding it; this case exercises header layout rather than suggestions.
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  await goToStep(studio, 'Data');
  const row = (height: number) => Array(5).fill({ height, bottom: height });
  await expect.poll(() => headerBoxes(studio)).toEqual(row(40));

  await columnButton(studio.getByRole('region', { name: 'Data editor' }), 'note').click();
  await studio.getByRole('menu').getByRole('menuitem', { name: /^Hide/ }).click();
  await expect
    .element(
      sourceGrid(studio)
        .getByRole('columnheader', { name: /^note/ })
        .getByText('Hidden', { exact: true }),
    )
    .toBeVisible();
  await expect.poll(() => headerBoxes(studio)).toEqual(row(60));
});

/** How far the table's columns reach past, or fall short of, its right edge, and whether it scrolls sideways. */
function widthFit(table: HTMLElement) {
  const headers = table.querySelectorAll('[role="columnheader"]');
  const last = headers[headers.length - 1]?.getBoundingClientRect().right ?? 0;
  return {
    gapRight: Math.round(table.getBoundingClientRect().right - last),
    scrollsSideways: table.scrollWidth > table.clientWidth,
  };
}

test('the Source and Prepared columns share the table width and scroll sideways once they no longer fit', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'a,b,c\n1,2,3\n4,5,6');
  const source = () => sourceGrid(studio).element() as HTMLElement;
  await expect.poll(() => widthFit(source())).toEqual({ gapRight: 0, scrollsSideways: false });
  await showData(studio, 'Prepared data');
  const prepared = () => preparedGrid(studio).element() as HTMLElement;
  await expect.poll(() => widthFit(prepared())).toEqual({ gapRight: 0, scrollsSideways: false });

  const wide = Array.from({ length: 9 }, (_, i) => `c${i}`);
  await importData(studio, `${wide.join(',')}\n${wide.map((_, i) => i).join(',')}`);
  await showData(studio, 'Source data');
  await expect.poll(() => widthFit(source()).scrollsSideways).toBe(true);
  await showData(studio, 'Prepared data');
  await expect.poll(() => widthFit(prepared()).scrollsSideways).toBe(true);
});
