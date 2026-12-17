import { expectUndo as expectUndoStep } from '../../../test/refine-controls';
/** Column alignment and width, and the table's default sort, sticky first column and totals row, in the rendered editor. */

import { resolveNumberFormatter } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { stockPerformance } from '@openstudio/core/samples/data/index';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, select } from '../../../test/visualize-step';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const tableSample = 'The details matter';
const rows = stockPerformance.data;
const dataOrder = rows.slice(0, 10).map((row) => row.ticker);
const highestPrices = [...rows]
  .sort((a, b) => b.price - a.price)
  .slice(0, 10)
  .map((row) => row.ticker);
const companyOrder = [...rows]
  .sort((a, b) => a.name.localeCompare(b.name))
  .slice(0, 10)
  .map((row) => row.ticker);
const formatPrice = resolveNumberFormatter('$,.2f', { surface: 'table' });
if (!formatPrice) throw new Error('Expected the sample price format to resolve.');
const totalPrice = formatPrice(rows.reduce((sum, row) => sum + row.price, 0));

function grid(studio: Studio) {
  return preview(studio).getByRole('grid', { name: /^Table:/ });
}

function tickerHeader(studio: Studio) {
  return grid(studio).getByRole('columnheader', { name: /^Ticker\b/ });
}

/** The Ticker cell of every row on the page, in the order shown. */
async function tickerCells(studio: Studio): Promise<Element[]> {
  const found = await grid(studio).getByRole('row').elements();
  return found.flatMap((row) => row.querySelector('[role="gridcell"]') ?? []);
}

async function firstPageTickers(studio: Studio): Promise<string[]> {
  return (await tickerCells(studio)).map((cell) => cell.textContent ?? '');
}

/** One computed style value for the Ticker header followed by each of its cells. */
async function tickerColumnStyle(
  studio: Studio,
  property: 'textAlign' | 'position',
): Promise<string[]> {
  const header = await tickerHeader(studio).findElement();
  return [header, ...(await tickerCells(studio))].map((cell) => getComputedStyle(cell)[property]);
}

/**
 * The width the engine sets on the Ticker header. The computed width is not used: the
 * browser's table layout keeps the column at its content minimum (about 98 px) whether
 * the width is 91 px or 120 px, so only the declared width tells the two apart.
 */
async function tickerHeaderWidth(studio: Studio): Promise<string> {
  const header = await tickerHeader(studio).findElement();
  if (!(header instanceof HTMLElement)) throw new Error('Expected the Ticker header element.');
  return header.style.width;
}

function totalsRow(studio: Studio) {
  return grid(studio)
    .getByRole('row')
    .filter({ hasText: /^Total/ });
}

function totalCells(studio: Studio) {
  return totalsRow(studio)
    .getByRole('gridcell')
    .elements()
    .map((cell) => cell.textContent);
}

/** Opens the Ticker column's controls. */
async function openTickerColumn(studio: Studio) {
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: 'Ticker', exact: true })
    .getByRole('button', { name: 'Ticker', exact: true })
    .click();
}

/** Picks one segment of a Segmented control the way a keyboard user does. */
async function chooseSegment(studio: Studio, group: string, option: string) {
  const radio = studio
    .getByRole('radiogroup', { name: group, exact: true })
    .getByRole('radio', { name: option, exact: true });
  (await radio.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(radio).toBeChecked();
}

async function openSample() {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await expect.poll(() => firstPageTickers(studio)).toEqual(dataOrder);
  return studio;
}

test('Alignment fits all four choices and the arrow keys move focus with the column alignment', async () => {
  const studio = await openSample();
  await openTickerColumn(studio);
  expect(await tickerColumnStyle(studio, 'textAlign')).toEqual(Array(11).fill('left'));

  const group = studio.getByRole('radiogroup', { name: 'Alignment', exact: true });
  const frame = (await group.findElement()).getBoundingClientRect();
  for (const name of ['Automatic', 'Left', 'Center', 'Right']) {
    const bounds = group.getByText(name, { exact: true }).element().getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(frame.left);
    expect(bounds.right).toBeLessThanOrEqual(frame.right);
  }

  await group.getByText('Left', { exact: true }).click();
  await expect.element(group.getByRole('radio', { name: 'Left' })).toBeChecked();
  await expectUndoStep(studio, 'Align the Ticker column left');
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(group.getByRole('radio', { name: 'Center' })).toHaveFocus();
  await expect.element(group.getByRole('radio', { name: 'Center' })).toBeChecked();
  await expect.poll(() => tickerColumnStyle(studio, 'textAlign')).toEqual(Array(11).fill('center'));
  await expectUndoStep(studio, 'Align the Ticker column center');

  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(group.getByRole('radio', { name: 'Right' })).toHaveFocus();
  await expect.element(group.getByRole('radio', { name: 'Right' })).toBeChecked();
  await expect.poll(() => tickerColumnStyle(studio, 'textAlign')).toEqual(Array(11).fill('right'));
  await expectUndoStep(studio, 'Align the Ticker column right');
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(group.getByRole('radio', { name: 'Automatic' })).toHaveFocus();
  await expect.element(group.getByRole('radio', { name: 'Automatic' })).toBeChecked();
  await expect.poll(() => tickerColumnStyle(studio, 'textAlign')).toEqual(Array(11).fill('left'));
  await expectUndoStep(studio, 'Use the automatic alignment for the Ticker column');
});

test('Width 120 sizes the Ticker header and an empty field returns it to automatic', async () => {
  const studio = await openSample();
  await openTickerColumn(studio);
  const width = studio.getByRole('textbox', { name: 'Width', exact: true });
  await expect.element(width).toHaveAccessibleDescription('Leave empty for automatic.');

  await width.fill('120');
  await studio.userEvent.tab();
  await expect.poll(() => tickerHeaderWidth(studio)).toBe('120px');
  await expectUndoStep(studio, 'Set the Ticker column width to 120 px');

  await width.fill('');
  await studio.userEvent.tab();
  await expect.poll(() => tickerHeaderWidth(studio)).not.toBe('120px');
  await expectUndoStep(studio, 'Use the automatic width for the Ticker column');
});

test('a width of 30 shows the error and changes nothing', async () => {
  const studio = await openSample();
  await openTickerColumn(studio);
  const before = await tickerHeaderWidth(studio);

  await studio.getByRole('textbox', { name: 'Width', exact: true }).fill('30');
  await studio.userEvent.tab();

  await expect
    .element(
      studio
        .getByText('“width” must be a whole number from 60 to 800, or empty for automatic.')
        .first(),
    )
    .toBeVisible();
  expect(await tickerHeaderWidth(studio)).toBe(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Default sort Price, Descending shows the ten highest prices and Data order restores the sample', async () => {
  const studio = await openSample();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Sort direction', exact: true }))
    .not.toBeInTheDocument();

  await select(studio, /Default sort$/, 'Price');
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Sort direction', exact: true })
        .getByRole('radio', { name: 'Descending', exact: true }),
    )
    .toBeChecked();
  await expect.poll(() => firstPageTickers(studio)).toEqual(highestPrices);
  await expectUndoStep(studio, 'Sort the table by Price, descending');

  await select(studio, /Default sort$/, 'Data order');
  await expect.poll(() => firstPageTickers(studio)).toEqual(dataOrder);
  await expectUndoStep(studio, 'Show the table in data order');
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Sort direction', exact: true }))
    .not.toBeInTheDocument();
});

test('Sort direction Ascending puts the lowest prices first', async () => {
  const studio = await openSample();
  await select(studio, /Default sort$/, 'Price');
  await chooseSegment(studio, 'Sort direction', 'Ascending');

  const lowestPrices = [...rows]
    .sort((a, b) => a.price - b.price)
    .slice(0, 10)
    .map((row) => row.ticker);
  await expect.poll(() => firstPageTickers(studio)).toEqual(lowestPrices);
  await expectUndoStep(studio, 'Sort the table by Price, ascending');
});

test('Default sort offers Data order and then each shown column by its heading', async () => {
  const studio = await openSample();
  await studio.getByRole('button', { name: /Default sort$/ }).click();
  const options = await studio.getByRole('listbox').getByRole('option').elements();
  expect(options.map((option) => option.textContent)).toEqual([
    'Data order',
    'Ticker',
    'Company',
    'Price',
    'YTD change (%)',
    'Sector',
    'Recent trend',
  ]);
});

test('Default sort applies after a header sort', async () => {
  const studio = await openSample();
  await grid(studio).getByRole('button', { name: 'Sort by Company', exact: true }).click();
  await expect.poll(() => firstPageTickers(studio)).toEqual(companyOrder);

  await select(studio, /Default sort$/, 'Price');
  await expect.poll(() => firstPageTickers(studio)).toEqual(highestPrices);

  await select(studio, /Default sort$/, 'Data order');
  await expect.poll(() => firstPageTickers(studio)).toEqual(dataOrder);
});

test('Sticky first column pins the Ticker cells and clears when unticked', async () => {
  const studio = await openSample();
  const sticky = studio.getByRole('checkbox', { name: 'Sticky first column', exact: true });
  expect(await tickerColumnStyle(studio, 'position')).not.toContain('sticky');

  (await sticky.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect
    .poll(async () => (await tickerColumnStyle(studio, 'position')).slice(1))
    .toEqual(Array(10).fill('sticky'));
  await expectUndoStep(studio, 'Keep the first column in view');

  await studio.userEvent.keyboard(' ');
  await expect
    .poll(async () => (await tickerColumnStyle(studio, 'position')).slice(1))
    .not.toContain('sticky');
  await expectUndoStep(studio, 'Let the first column scroll away');
});

test('Totals row adds a Total row with the summed prices and is removed when unticked', async () => {
  const studio = await openSample();
  const toggle = studio.getByRole('checkbox', { name: 'Totals row', exact: true });
  await expect.element(totalsRow(studio)).not.toBeInTheDocument();

  (await toggle.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  const total = totalsRow(studio);
  await expect.element(total).toBeVisible();
  await expect.element(total.getByRole('gridcell').first()).toHaveTextContent('Total');
  await expect.element(total.getByRole('gridcell').nth(2)).toHaveTextContent(totalPrice);
  await expectUndoStep(studio, 'Show a totals row');

  await studio.userEvent.keyboard(' ');
  await expect.element(totalsRow(studio)).not.toBeInTheDocument();
  await expectUndoStep(studio, 'Hide the totals row');
});

test('Choosing Trips excludes route numbers and rates from the total even while searching', async () => {
  const studio = await renderStudio();
  await importTable(
    studio,
    `Route,Neighborhood,Trips,On time,Average delay
7,River Grove,1200,92%,3.1
19,Downtown,800,94%,2.6
21,Westwood,120,78%,7.2
36,Meadow Park,700,90%,4.4
44,South Village,1334,95%,2.1
62,North Hills,754,88%,3.4
71,Oak Forest,899,97%,1.1
83,Highland Heights,500,84%,5.4`,
  );
  await goToTab(studio, 'Refine');
  const panel = studio.getByRole('tabpanel');
  await panel.getByText('Let readers search', { exact: true }).click();
  await expectUndoStep(studio, 'Show table search');
  await select(studio, /Rows per page$/, '5');
  await expectUndoStep(studio, 'Show 5 rows per page');
  await panel.getByText('Totals row', { exact: true }).click();
  await expectUndoStep(studio, 'Show a totals row');
  const sums = panel.getByRole('group', { name: 'Columns to sum' });
  await expect.element(sums).toBeVisible();
  await expect
    .element(panel.getByRole('checkbox', { name: 'Totals row' }))
    .toHaveAccessibleDescription(
      'Sums include matching rows across all pages. Adding rates or numeric IDs can be misleading.',
    );
  const checked = () =>
    sums
      .getByRole('checkbox', { checked: true })
      .elements()
      .map((box) => (box instanceof HTMLInputElement ? box.labels?.[0]?.textContent : null));
  await expect.poll(checked).toEqual(['Route', 'Trips', 'On time', 'Average delay']);
  for (const field of ['Route', 'On time', 'Average delay']) {
    await sums.getByText(field, { exact: true }).click();
    await expectUndoStep(studio, 'Choose columns to total');
  }
  await expect.poll(checked).toEqual(['Trips']);

  // The second page, a search and its removal must all keep the same selected sum.
  const chart = preview(studio);
  const total = () => totalCells(studio);
  await chart.getByRole('button', { name: 'Next page' }).click();
  await expect.element(chart.getByText('Showing 6-8 of 8')).toBeVisible();
  await expect.poll(total).toEqual(['Total', '', '6,307', '', '']);
  const search = chart.getByRole('searchbox', { name: 'Search table' });
  await search.fill('Downtown');
  const match = chart.getByText('1 matching row', { exact: true });
  await expect.element(match).toBeVisible();
  await expect.poll(total).toEqual(['Total', '', '800', '', '']);
  await search.clear();
  await expect.poll(total).toEqual(['Total', '', '6,307', '', '']);
  await expect.element(match).not.toBeInTheDocument();
  await expectUndoStep(studio, 'Choose columns to total');
});

test('Identical headings keep distinct sums and clearing the last one hides the row', async () => {
  const spec = tableSpec(
    [
      { Stop: 'West', Trips: 20 },
      { Stop: 'East', Trips: 40 },
    ],
    {
      chrome: { title: 'Boardings' },
      columns: [{ key: 'Stop' }, { key: 'Trips' }, { key: 'Trips', total: false }],
      totalRow: true,
    },
  );
  const studio = await renderStudio({ project: newProject(spec) });
  const sums = studio.getByRole('group', { name: 'Columns to sum' });
  const first = sums.getByText('Trips (column 2)', { exact: true });
  const second = sums.getByText('Trips (column 3)', { exact: true });
  const cells = () => totalCells(studio);
  await expect.poll(cells).toEqual(['Total', '60', '']);
  // Move the sum to the second instance before turning the only remaining sum off.
  await second.click();
  await expectUndoStep(studio, 'Choose columns to total');
  await expect.poll(cells).toEqual(['Total', '60', '60']);
  await first.click();
  await expectUndoStep(studio, 'Choose columns to total');
  await expect.poll(cells).toEqual(['Total', '', '60']);
  await second.click();
  await expectUndoStep(studio, 'Hide the totals row');
  await expect.element(totalsRow(studio)).not.toBeInTheDocument();
  await expect.element(studio.getByRole('checkbox', { name: 'Totals row' })).not.toBeChecked();
});

test('Hiding the only sum offers another choice before a totals row can return', async () => {
  const spec = tableSpec(
    [
      { Stop: 'West', Trips: 20, Miles: 80 },
      { Stop: 'East', Trips: 40, Miles: 60 },
    ],
    {
      chrome: { title: 'Routes' },
      columns: [
        { key: 'Stop', total: false },
        { key: 'Trips', total: true },
        { key: 'Miles', total: false },
      ],
      totalRow: true,
    },
  );
  const studio = await renderStudio({ project: newProject(spec) });
  const toggle = studio.getByRole('checkbox', { name: 'Totals row' });
  await expect.poll(() => totalCells(studio)).toEqual(['Total', '60', '']);
  // Enter the Columns grid through its first row, then move past the drag handle.
  const list = studio.getByRole('grid', { name: 'Columns', exact: true });
  (await list.getByRole('row', { name: 'Stop', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{ArrowDown}{ArrowRight}{ArrowRight}');
  await expect.element(list.getByRole('checkbox', { name: 'Show Trips' })).toHaveFocus();
  await studio.userEvent.keyboard(' ');
  await expectUndoStep(studio, 'Hide the Trips column');
  await expect.element(totalsRow(studio)).not.toBeInTheDocument();
  await expect.element(toggle).not.toBeChecked();
  await expect.element(toggle).toBeDisabled();
  await expect
    .element(toggle)
    .toHaveAccessibleDescription(
      'Choose a column below to show totals. Adding rates or numeric IDs can be misleading.',
    );
  const sums = studio.getByRole('group', { name: 'Columns to sum' });
  await expect.element(sums.getByRole('checkbox', { name: 'Miles' })).not.toBeChecked();
  await sums.getByText('Miles', { exact: true }).click();
  await expectUndoStep(studio, 'Choose columns to total');
  await expect.element(toggle).toBeChecked();
  await expect.element(toggle).toBeEnabled();
  await expect.poll(() => totalCells(studio)).toEqual(['Total', '140']);
});
