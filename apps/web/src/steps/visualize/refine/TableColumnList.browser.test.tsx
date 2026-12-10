/** The Columns list in table Refine: reorder by drag, show and hide, and the selected column's settings. */

import { newProject } from '@openstudio/core/project';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import {
  chooseSample,
  preview,
  type Studio,
  sectionHead,
  select,
} from '../../../test/visualize-step';

const tableSample = 'The details matter';
const stockHeadings = ['Ticker', 'Company', 'Price', 'YTD change (%)', 'Sector', 'Recent trend'];

/** The Columns list in the inspector. */
function columnList(studio: Studio) {
  return studio.getByRole('grid', { name: 'Columns', exact: true });
}

/** The list row for `heading`. */
function listRow(studio: Studio, heading: string) {
  return columnList(studio).getByRole('row', { name: heading, exact: true });
}

/** The "Show <heading>" checkbox in that heading's row. */
function showBox(studio: Studio, heading: string) {
  return listRow(studio, heading).getByRole('checkbox', { name: `Show ${heading}`, exact: true });
}

/** Toggles the "Show <heading>" checkbox the way a keyboard user does. */
async function toggleShown(studio: Studio, heading: string) {
  (await showBox(studio, heading).findElement()).focus();
  await studio.userEvent.keyboard(' ');
}

/** Opens a column's settings by pressing its heading in the list. */
async function pressColumn(studio: Studio, heading: string) {
  await listRow(studio, heading).getByRole('button', { name: heading, exact: true }).click();
}

/** Drags `heading`'s row by its handle onto the top edge of `above`'s row. */
async function dragAbove(studio: Studio, heading: string, above: string) {
  await studio.userEvent.dragAndDrop(listRow(studio, heading), listRow(studio, above), {
    sourcePosition: { x: 20, y: 12 },
    targetPosition: { x: 20, y: 2 },
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Checks the canvas shows exactly these column headers, in order. */
async function expectHeaders(studio: Studio, headings: string[]) {
  const headers = preview(studio).getByRole('columnheader');
  await expect.element(headers).toHaveLength(headings.length);
  for (const [index, heading] of headings.entries())
    await expect
      .element(headers.nth(index))
      .toHaveAccessibleName(new RegExp(`^${escapeRegExp(heading)}(\\s|$)`));
}

/** Checks the list rows are exactly these headings, in order, each with its Show state. */
async function expectRows(studio: Studio, rows: [heading: string, shown: boolean][]) {
  await expect.element(columnList(studio).getByRole('row')).toHaveLength(rows.length);
  for (const [index, [heading, shown]] of rows.entries()) {
    await expect
      .element(columnList(studio).getByRole('row').nth(index))
      .toHaveAccessibleName(heading);
    const box = showBox(studio, heading);
    if (shown) await expect.element(box).toBeChecked();
    else await expect.element(box).not.toBeChecked();
  }
}

/** The editor's notification region, where a refused change says why. */
function notice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

async function expectUndo(studio: Studio, label: string) {
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription(label);
}

/** The open column's heading field, which names the column the settings are for. */
function headingField(studio: Studio) {
  return studio.getByRole('textbox', { name: 'Column heading', exact: true });
}

/** Checks the settings are open on `heading` and its row is the one marked current. */
async function expectOpenOn(studio: Studio, heading: string) {
  await expect
    .element(sectionHead(studio, `${heading} Column`))
    .toHaveAttribute('aria-expanded', 'true');
  await expect.element(headingField(studio)).toHaveValue(heading);
  await expect.element(listRow(studio, heading)).toHaveAttribute('aria-selected', 'true');
}

test('the list shows each stock column in order, checked, then the unshown flows field', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await expectRows(studio, [
    ...stockHeadings.map((heading) => [heading, true] as [string, boolean]),
    ['flows', false],
  ]);
});

test('a pointer drag of Price above Company reorders the canvas headers with a named undo step', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await expectHeaders(studio, stockHeadings);
  await dragAbove(studio, 'Price', 'Company');
  await expectHeaders(studio, [
    'Ticker',
    'Price',
    'Company',
    'YTD change (%)',
    'Sector',
    'Recent trend',
  ]);
  await expectUndo(studio, 'Move the Price column to position 2');
});

test('a keyboard drag of Price up one place gives the same order', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await expectHeaders(studio, stockHeadings);
  const handle = listRow(studio, 'Price').getByRole('button', { name: /^Drag\b/ });
  (await handle.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  // The drag starts on the gap after Price; the gap above it is where Price already is.
  await studio.userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await studio.userEvent.keyboard('{Enter}');
  await expectHeaders(studio, [
    'Ticker',
    'Price',
    'Company',
    'YTD change (%)',
    'Sector',
    'Recent trend',
  ]);
});

test('unticking Sector removes its header and lists it unchecked after the shown columns; ticking it appends it', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await expectHeaders(studio, stockHeadings);

  await toggleShown(studio, 'Sector');
  await expectHeaders(studio, ['Ticker', 'Company', 'Price', 'YTD change (%)', 'Recent trend']);
  await expectRows(studio, [
    ['Ticker', true],
    ['Company', true],
    ['Price', true],
    ['YTD change (%)', true],
    ['Recent trend', true],
    ['Sector', false],
    ['flows', false],
  ]);
  await expectUndo(studio, 'Hide the Sector column');

  await toggleShown(studio, 'Sector');
  await expectHeaders(studio, [
    'Ticker',
    'Company',
    'Price',
    'YTD change (%)',
    'Recent trend',
    'Sector',
  ]);
  await expectUndo(studio, 'Show the Sector column');
});

test('hiding the only column of a table is refused', async () => {
  const studio = await renderStudio({
    project: newProject({ ...ratesTable, columns: [{ key: 'Year' }] }),
  });
  await expectHeaders(studio, ['Year']);
  await toggleShown(studio, 'Year');
  await expect
    .element(notice(studio).getByText('A table needs at least one column.', { exact: true }))
    .toBeVisible();
  await expectHeaders(studio, ['Year']);
  await expect.element(showBox(studio, 'Year')).toBeChecked();
});

test('hiding the default sort column is refused and Price stays', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await select(studio, /Default sort$/, 'Price');
  await toggleShown(studio, 'Price');
  await expect
    .element(
      notice(studio)
        .getByRole('status')
        .getByText('The table is sorted by Price.', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(
      notice(studio)
        .getByRole('status')
        .getByText('Choose another default sort first.', { exact: true }),
    )
    .toBeVisible();
  await expectHeaders(studio, stockHeadings);
  await expect.element(showBox(studio, 'Price')).toBeChecked();
});

test('a refusal on Refine stays when the author opens another Visualize tab', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await select(studio, /Default sort$/, 'Price');
  await toggleShown(studio, 'Price');
  const title = notice(studio)
    .getByRole('status')
    .getByText('The table is sorted by Price.', { exact: true });
  await expect.element(title).toBeVisible();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(title).toBeVisible();
});

test('pressing a column opens its settings above the list, switches between columns and closes', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  const priceSection = sectionHead(studio, 'Price Column');
  await expect.element(priceSection).not.toBeInTheDocument();

  await pressColumn(studio, 'Price');
  await expectOpenOn(studio, 'Price');
  const section = await priceSection.findElement();
  const list = await columnList(studio).findElement();
  expect(section.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await pressColumn(studio, 'Ticker');
  await expectOpenOn(studio, 'Ticker');
  await expect.element(priceSection).not.toBeInTheDocument();
  await expect.element(listRow(studio, 'Price')).toHaveAttribute('aria-selected', 'false');

  await studio.getByRole('button', { name: 'Close column settings', exact: true }).click();
  await expect.element(sectionHead(studio, 'Ticker Column')).not.toBeInTheDocument();
  await expect.element(headingField(studio)).not.toBeInTheDocument();
  await expect.element(listRow(studio, 'Ticker')).toHaveAttribute('aria-selected', 'false');
});

test('clearing the Column heading names the section and the list row by the field key', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await pressColumn(studio, 'Price');
  await expectOpenOn(studio, 'Price');

  await headingField(studio).fill('');
  await studio.userEvent.tab();

  await expect
    .element(sectionHead(studio, 'price Column'))
    .toHaveAttribute('aria-expanded', 'true');
  await expect.element(listRow(studio, 'price')).toHaveAttribute('aria-selected', 'true');
  await expect.element(listRow(studio, 'Price')).not.toBeInTheDocument();
});

test('the open column follows its own moves, moves past it and an undo', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await pressColumn(studio, 'Price');
  await expectOpenOn(studio, 'Price');

  await dragAbove(studio, 'Price', 'Ticker');
  await expectHeaders(studio, [
    'Price',
    'Ticker',
    'Company',
    'YTD change (%)',
    'Sector',
    'Recent trend',
  ]);
  await expectOpenOn(studio, 'Price');

  await dragAbove(studio, 'Ticker', 'Price');
  await expectHeaders(studio, [
    'Ticker',
    'Price',
    'Company',
    'YTD change (%)',
    'Sector',
    'Recent trend',
  ]);
  await expectOpenOn(studio, 'Price');

  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectHeaders(studio, [
    'Price',
    'Ticker',
    'Company',
    'YTD change (%)',
    'Sector',
    'Recent trend',
  ]);
  await expectOpenOn(studio, 'Price');
});

test('hiding a column before the open one keeps it open; hiding the open one closes it', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await pressColumn(studio, 'Sector');
  await expectOpenOn(studio, 'Sector');

  await toggleShown(studio, 'Company');
  await expectHeaders(studio, ['Ticker', 'Price', 'YTD change (%)', 'Sector', 'Recent trend']);
  await expectOpenOn(studio, 'Sector');

  await toggleShown(studio, 'Sector');
  await expectHeaders(studio, ['Ticker', 'Price', 'YTD change (%)', 'Recent trend']);
  await expect.element(sectionHead(studio, 'Sector Column')).not.toBeInTheDocument();
  await expect.element(headingField(studio)).not.toBeInTheDocument();
});

test('hiding a column before the first of two Rate columns keeps the settings on that Rate column', async () => {
  const studio = await renderStudio({
    project: newProject({
      ...ratesTable,
      columns: [...ratesTable.columns, { key: 'Rate', label: 'Change rate' }],
    }),
  });
  await pressColumn(studio, 'Rate');
  await expectOpenOn(studio, 'Rate');

  await toggleShown(studio, 'Year');
  await expectHeaders(studio, ['Rate', 'Change rate']);
  await expectOpenOn(studio, 'Rate');
  await expect.element(listRow(studio, 'Change rate')).toHaveAttribute('aria-selected', 'false');
});

test('Enter on a focused column row opens its settings', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await expect.element(headingField(studio)).not.toBeInTheDocument();
  (await listRow(studio, 'Price').findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expectOpenOn(studio, 'Price');
});

test('undoing a move of the second of two Rate columns closes its settings and leaves the first Rate alone', async () => {
  const studio = await renderStudio({
    project: newProject({
      ...ratesTable,
      columns: [...ratesTable.columns, { key: 'Rate', label: 'Change rate' }],
    }),
  });
  await pressColumn(studio, 'Change rate');
  await expectOpenOn(studio, 'Change rate');
  await dragAbove(studio, 'Change rate', 'Rate');
  await expectHeaders(studio, ['Year', 'Change rate', 'Rate']);
  await expectOpenOn(studio, 'Change rate');

  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectHeaders(studio, ['Year', 'Rate', 'Change rate']);
  await expect.element(headingField(studio)).not.toBeInTheDocument();
  await expect.element(listRow(studio, 'Rate')).toHaveAttribute('aria-selected', 'false');
  await expect.element(listRow(studio, 'Change rate')).toHaveAttribute('aria-selected', 'false');
  await expect
    .element(preview(studio).getByRole('columnheader').nth(1))
    .toHaveAccessibleName(/^Rate$/);
});
