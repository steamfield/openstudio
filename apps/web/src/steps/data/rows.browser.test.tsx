/** The row header menu on the Data step: insert rows above or below, delete a row, and what each does to identities and notices. */

import { expect, test } from 'vitest';
import { downloadProject, importData, type Studio } from '../../test/data-step';
import { cell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';

const PLACES = [
  ['Alder', 5.3],
  ['Birch', 4.9],
  ['Cedar', 4.4],
  ['Dune', 3.9],
  ['Elm', 3.7],
  ['Fir', 8.1],
  ['Gorse', 5.4],
] as const;
const PLACE_DATA = ['Place,Rate', ...PLACES.map(([place, rate]) => `${place},${rate}`)].join('\n');

const STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'Florida',
  'Georgia',
];
const RATES = ['3.1', '6.4', '4.0', '3.3', '5.2', '8.1*', '4.4', '4.2', '2.9', '3.4'];
/** Ten states whose sixth rate is footnoted, so Rate reads as text with its odd value in row 6. */
const MIXED = ['State,Rate', ...STATES.map((state, i) => `${state},${RATES[i]}`)].join('\n');
const MIXED_NOTICE = (row: number) =>
  `Rate is read as text. 9 of 10 values look like numbers. Row ${row} holds “8.1*”. A chart cannot use this column for values until it is a number.`;

interface SourceRow {
  _rowId: string;
  Place: string | null;
  Rate: number | null;
}

/** The source rows of the open document, as its downloaded project holds them. */
async function sourceRows(studio: Studio): Promise<SourceRow[]> {
  return (await downloadProject(studio)).source;
}

function table(rows: SourceRow[]): (string | number | null)[][] {
  return rows.map(({ Place, Rate }) => [Place, Rate]);
}

const original = PLACES.map(([place, rate]) => [place, rate]);

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function grid(studio: Studio) {
  return studio.getByRole('grid', { name: 'Data editor', exact: true });
}

/** Opens row `row`'s menu and presses `item`. */
async function chooseRowAction(studio: Studio, row: number, item: string) {
  await grid(studio)
    .getByRole('button', { name: `Row ${row}. Open row menu`, exact: true })
    .click();
  await studio.getByRole('menu').getByRole('menuitem', { name: item, exact: true }).click();
}

async function openPlaces() {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, PLACE_DATA);
  return studio;
}

test('Insert row above adds an empty row in that place and shifts the rest down, as one undo step', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await chooseRowAction(studio, 3, 'Insert row above');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Add a row');
  const after = await sourceRows(studio);
  expect(table(after)).toEqual([...original.slice(0, 2), [null, null], ...original.slice(2)]);
  await expectCell(studio, 'Place', 3, '');
  await expectCell(studio, 'Place', 4, 'Cedar');

  await undoButton(studio).click();
  expect(await sourceRows(studio)).toEqual(before);
});

test('Insert row below adds an empty row after that row', async () => {
  const studio = await openPlaces();
  await chooseRowAction(studio, 3, 'Insert row below');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Add a row');
  expect(table(await sourceRows(studio))).toEqual([
    ...original.slice(0, 3),
    [null, null],
    ...original.slice(3),
  ]);
});

test('an inserted row gets an identity no other row has, and the rows around it keep theirs', async () => {
  const studio = await openPlaces();
  const ids = (await sourceRows(studio)).map((row) => row._rowId);
  await chooseRowAction(studio, 3, 'Insert row above');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Add a row');
  const after = (await sourceRows(studio)).map((row) => row._rowId);
  expect(after.slice(0, 2)).toEqual(ids.slice(0, 2));
  expect(after.slice(3)).toEqual(ids.slice(2));
  expect(ids).not.toContain(after[2]);
  expect(after[2]).toBeTruthy();
});

test('Delete row removes that row, and undo brings it back with its old identity', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await chooseRowAction(studio, 3, 'Delete row');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Delete row 3');
  const after = await sourceRows(studio);
  expect(after).toEqual([...before.slice(0, 2), ...before.slice(3)]);
  await expectCell(studio, 'Place', 3, 'Dune');

  await undoButton(studio).click();
  expect(await sourceRows(studio)).toEqual(before);
});

test('deleting the only row is refused with a sentence and keeps it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Place,Rate\nAlder,5.3');
  const before = await sourceRows(studio);
  await chooseRowAction(studio, 1, 'Delete row');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('A table needs at least one row.', { exact: true }),
    )
    .toBeVisible();
  await expectCell(studio, 'Place', 1, 'Alder');
  expect(await sourceRows(studio)).toEqual(before);
});

test('an unread value moves with its row: inserting above it updates the notice, and deleting it removes the notice', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, MIXED);
  const notices = studio.getByRole('region', { name: 'Column notices', exact: true });
  await expect.element(notices.getByText(MIXED_NOTICE(6), { exact: true })).toBeVisible();

  await chooseRowAction(studio, 6, 'Insert row above');
  await expect.element(notices.getByText(MIXED_NOTICE(7), { exact: true })).toBeVisible();
  await expect.element(notices.getByText(MIXED_NOTICE(6), { exact: true })).not.toBeInTheDocument();
  await notices.getByRole('button', { name: 'Go to row 7', exact: true }).click();
  await expect.element(cell(studio, 'Rate', 7)).toHaveFocus();
  await expect.element(cell(studio, 'Rate', 7)).toHaveTextContent('8.1*');

  await chooseRowAction(studio, 7, 'Delete row');
  await expect.element(notices).not.toBeInTheDocument();
});
