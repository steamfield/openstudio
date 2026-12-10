/** Selecting a table column by pressing its header label on the canvas, with the stock sample at the Desktop and Phone previews. */

import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { chooseSample, goToStep, preview, type Studio, sectionHead } from '../test/visualize-step';

const TABLE_SAMPLE = 'The details matter';
const STOCK_HEADINGS = ['Ticker', 'Company', 'Price', 'YTD change (%)', 'Sector', 'Recent trend'];
/** The headings the Phone preview's priority layout keeps in its header. */
const PRIORITY_HEADINGS = ['Ticker', 'Price', 'YTD change (%)'];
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

/** Opens the stock table sample on Visualize, Refine at the `width` preview. */
async function openStockTable(width: 'Desktop' | 'Phone' = 'Desktop'): Promise<Studio> {
  const studio = await renderStudio();
  await chooseSample(studio, TABLE_SAMPLE);
  const widths = studio.getByRole('radiogroup', { name: 'Preview width', exact: true });
  await widths.getByText(width, { exact: true }).click();
  await expect.element(widths.getByRole('radio', { name: width, exact: true })).toBeChecked();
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

test('moving the selected Price column, and undoing the move, keeps its header pressed', async () => {
  const studio = await openStockTable();
  await headerButton(studio, 'Price').click();
  await expectHeaderPressed(studio, 'Price');
  const handle = listRow(studio, 'Price').getByRole('button', { name: /^Drag\b/ });
  (await handle.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  // The drag starts on the gap after Price; the gap above it is where Price already is.
  await studio.userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(preview(studio).getByRole('columnheader').nth(1))
    .toHaveAccessibleName('Price Sort by Price');
  await expectHeaderPressed(studio, 'Price');
  await expectSettingsOn(studio, 'Price');

  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(preview(studio).getByRole('columnheader').nth(2))
    .toHaveAccessibleName('Price Sort by Price');
  await expectHeaderPressed(studio, 'Price');
  await expectSettingsOn(studio, 'Price');
});

test('Escape on the canvas closes the column settings', async () => {
  const studio = await openStockTable();
  await headerButton(studio, 'Price').click();
  await expectSettingsOn(studio, 'Price');
  await expectHeaderPressed(studio, 'Price');

  // Return focus from Column heading to the selected header before using the canvas shortcut.
  await headerButton(studio, 'Price').click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(sectionHead(studio, 'Price Column')).not.toBeInTheDocument();
  await expect.element(listRow(studio, 'Price')).toHaveAttribute('aria-selected', 'false');
  await expectHeaderPressed(studio, '');

  await listRow(studio, 'Price').getByRole('button', { name: 'Price', exact: true }).click();
  await expectSettingsOn(studio, 'Price');
  await expectHeaderPressed(studio, 'Price');
});

test('at the Phone preview only priority columns have header buttons and the list still opens settings', async () => {
  const studio = await openStockTable('Phone');
  // The stock sample gives Ticker, Price and YTD change priority 1; the rest fold into details.
  for (const heading of STOCK_HEADINGS) {
    const button = expect.element(headerButton(studio, heading));
    if (PRIORITY_HEADINGS.includes(heading)) await button.toBeInTheDocument();
    else await button.not.toBeInTheDocument();
  }
  await listRow(studio, 'Sector').getByRole('button', { name: 'Sector', exact: true }).click();
  await expectSettingsOn(studio, 'Sector');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(headerButton(studio, 'Ticker')).toHaveAttribute('aria-pressed', 'false');
});
