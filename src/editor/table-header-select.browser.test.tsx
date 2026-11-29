/** Selecting a table column by pressing its header label on the canvas, with the stock sample at the Desktop preview. */

import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { chooseSample, goToStep, preview, type Studio, sectionHead } from '../test/visualize-step';

const TABLE_SAMPLE = 'The details matter';
const STOCK_HEADINGS = ['Ticker', 'Company', 'Price', 'YTD change (%)', 'Sector', 'Recent trend'];
/** The first page's tickers in the sample's order, and sorted by price from lowest. */
const FIRST_PAGE_TICKERS = [
  'AAPL',
  'MSFT',
  'GOOGL',
  'AMZN',
  'NVDA',
  'META',
  'TSLA',
  'JPM',
  'V',
  'JNJ',
];
const FIRST_PAGE_BY_PRICE = [
  'PFE',
  'BAC',
  'DIS',
  'GOOGL',
  'AMZN',
  'PG',
  'JNJ',
  'WMT',
  'JPM',
  'AAPL',
];

/** Opens the stock table sample on Visualize, Refine at the Desktop preview. */
async function openStockTable(): Promise<Studio> {
  const studio = await renderStudio();
  await chooseSample(studio, TABLE_SAMPLE);
  const widths = studio.getByRole('radiogroup', { name: 'Preview width', exact: true });
  await widths.getByText('Desktop', { exact: true }).click();
  await expect.element(widths.getByRole('radio', { name: 'Desktop', exact: true })).toBeChecked();
  return studio;
}

/** The sort button in `heading`'s canvas header. */
function sortButton(studio: Studio, heading: string) {
  return preview(studio).getByRole('button', { name: `Sort by ${heading}`, exact: true });
}

/** The canvas header cell for `heading`, named by its select and sort buttons. */
function sortableHeader(studio: Studio, heading: string) {
  return preview(studio).getByRole('columnheader', {
    name: `${heading} Sort by ${heading}`,
    exact: true,
  });
}

/** The select button holding `heading`'s label in its canvas header. */
function headerButton(studio: Studio, heading: string) {
  return preview(studio).getByRole('button', { name: heading, exact: true });
}

/** The row for `heading` in the Refine Columns list. */
function listRow(studio: Studio, heading: string) {
  return studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: heading, exact: true });
}

/** Checks the column settings are open on `heading` and its list row is the one marked current. */
async function expectSettingsOn(studio: Studio, heading: string) {
  await expect
    .element(sectionHead(studio, `${heading} Column`))
    .toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Column heading', exact: true }))
    .toHaveValue(heading);
  for (const other of STOCK_HEADINGS)
    await expect
      .element(listRow(studio, other))
      .toHaveAttribute('aria-selected', String(other === heading));
}

/** Checks exactly `heading`'s canvas header button is pressed. */
async function expectHeaderPressed(studio: Studio, heading: string) {
  for (const other of STOCK_HEADINGS)
    await expect
      .element(headerButton(studio, other))
      .toHaveAttribute('aria-pressed', String(other === heading));
}

/** The Ticker cell of each body row on the canvas, top to bottom. */
async function canvasTickers(studio: Studio): Promise<string[]> {
  const rows = await preview(studio).getByRole('row').all();
  // The first row is the header; each body row's first cell is its ticker.
  const cells = rows.slice(1).map((row) => row.getByRole('gridcell').first().element().textContent);
  return cells.map((text) => text?.trim() ?? '');
}

test('pressing the Price header on the canvas opens the Price settings and marks its row and header', async () => {
  const studio = await openStockTable();
  await expectHeaderPressed(studio, '');
  await headerButton(studio, 'Price').click();
  await expectSettingsOn(studio, 'Price');
  await expectHeaderPressed(studio, 'Price');
});

test('pressing the Ticker row in the list moves the pressed header from Price to Ticker', async () => {
  const studio = await openStockTable();
  await headerButton(studio, 'Price').click();
  await expectHeaderPressed(studio, 'Price');
  await listRow(studio, 'Ticker').getByRole('button', { name: 'Ticker', exact: true }).click();
  await expectSettingsOn(studio, 'Ticker');
  await expectHeaderPressed(studio, 'Ticker');
});

test('the Price sort button sorts the first page by price and the settings stay on Price', async () => {
  const studio = await openStockTable();
  await headerButton(studio, 'Price').click();
  await expect.poll(() => canvasTickers(studio)).toEqual(FIRST_PAGE_TICKERS);
  await sortButton(studio, 'Price').click();
  await expect.element(sortableHeader(studio, 'Price')).toHaveAttribute('aria-sort', 'ascending');
  await expect.poll(() => canvasTickers(studio)).toEqual(FIRST_PAGE_BY_PRICE);
  await expectSettingsOn(studio, 'Price');
  await expectHeaderPressed(studio, 'Price');
});

test('a header press from the Annotate tab switches to Refine with Price open', async () => {
  const studio = await openStockTable();
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  await annotate.click();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await headerButton(studio, 'Price').click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expectSettingsOn(studio, 'Price');
  await expectHeaderPressed(studio, 'Price');
});

test('in Publish the header has no select button but keeps its sort button', async () => {
  const studio = await openStockTable();
  await expect.element(headerButton(studio, 'Price')).toBeInTheDocument();
  await goToStep(studio, 'Publish');
  await expect.element(sortButton(studio, 'Price')).toBeInTheDocument();
  await expect.element(headerButton(studio, 'Price')).not.toBeInTheDocument();
});
