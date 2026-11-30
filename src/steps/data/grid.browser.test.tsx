import type { TableSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { importDelimited } from '../../core/document';
import { tableProject } from '../../core/new-chart';
import { openStore } from '../../store/open-store';
import { copy, paste } from '../../test/clipboard';
import {
  columnButton,
  downloadProject,
  goToStep,
  importData,
  importTable,
  preview,
  readAs,
  type Studio,
} from '../../test/data-step';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { cell, editCell, expectCell } from '../../test/grid';
import { holdChartWrites } from '../../test/storage';
import { renderStudio } from '../../test/studio';

const OBSERVATIONS = 'country,value,code\nJapan,84.7,001\nBrazil,75.8,002';

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

test('editing a source cell updates the chart preview', async () => {
  const studio = await renderStudio();
  await importTable(studio, OBSERVATIONS);
  await editCell(studio, 'value', 1, '90.5');
  await goToStep(studio, 'Visualize');
  await expect
    .element(preview(studio).getByRole('gridcell', { name: '90.50', exact: true }))
    .toBeVisible();
});

test('reading a code column as Number refuses its leading zeros and keeps the codes', async () => {
  const studio = await renderStudio();
  await importData(studio, OBSERVATIONS);
  await readAs(studio, 'code', 'Number');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(
      notice.getByText('“001” is not a number in code. Correct the value or read code as text.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expectCell(studio, 'code', 1, '001');
  await expectCell(studio, 'code', 2, '002');
});

test('an invalid number is announced and keeps both committed values', async () => {
  const studio = await renderStudio();
  await importData(studio, OBSERVATIONS);
  await editCell(grid(studio), 'value', 1, '90.5');
  await editCell(grid(studio), 'value', 2, 'not a number');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(
      notice.getByText(
        '“not a number” is not a number in value. Correct the value or read value as text.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await goToStep(studio, 'Visualize');
  await goToStep(studio, 'Data');
  await expectCell(grid(studio), 'value', 1, '90.5');
  await expectCell(grid(studio), 'value', 2, '75.8');
});

test('the grid scrolls to the last row and edits it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const editor = grid(studio);
  await expectCell(editor, 'revenue', 1, '280');
  await expect.element(cell(editor, 'revenue', 30)).not.toBeInTheDocument();
  await editCell(editor, 'revenue', 30, '901');
  await expectCell(editor, 'revenue', 30, '901');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit revenue, row 30');
  await expectCell(editor, 'revenue', 1, '280');
});

test('choosing a sample starts a new chart and keeps the original', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  const sample = 'Two countries, more than a billion people each';
  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();
  await expect.element(studio.getByRole('tablist', { name: 'Visualize' })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: `${sample}, document menu` }))
    .toBeVisible();
  expect(location.hash.split('/')[2]).not.toBe(original.split('/')[2]);
  location.hash = original;
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();
  await expectCell(studio, 'revenue', 1, '280');
});

test('choosing two samples before the first saves creates only the first sample', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const release = await holdChartWrites();
  try {
    await studio
      .getByRole('button', { name: 'A clear comparison', exact: true })
      .click({ timeout: 3000 });
    await studio
      .getByRole('button', { name: 'A geographic lens', exact: true })
      .click({ timeout: 3000 });
  } finally {
    await release();
  }

  const title = 'Two countries, more than a billion people each';
  await expect
    .element(studio.getByRole('button', { name: `${title}, document menu`, exact: true }))
    .toBeVisible();
  const { store } = await openStore();
  expect((await store.list()).map((chart) => chart.title).sort()).toEqual([SAMPLE_TITLE, title]);
});

type Value = string | number | null;
type SourceRow = Record<string, Value>;

const COLUMNS = ['Place', 'Rate', 'Note', 'Count'];
const PLACES: Value[][] = [
  ['Alder', 5.3, 'a1', 10],
  ['Birch', 4.9, 'b1', 20],
  ['Cedar', 4.4, 'c1', 30],
  ['Dune', 3.9, 'd1', 40],
  ['Elm', 3.7, 'e1', 50],
  ['Fir', 8.1, 'f1', 60],
  ['Gorse', 5.4, 'g1', 70],
  ['Holly', 5.1, 'h1', 80],
];
const PLACE_DATA = [COLUMNS.join(','), ...PLACES.map((row) => row.join(','))].join('\n');
const PHONE = { width: 390, height: 844 };

async function openPlaces(viewport?: { width: number; height: number }) {
  const studio = await renderStudio({ hash: '#/data', viewport });
  await importData(studio, PLACE_DATA);
  return studio;
}

/** The source rows of the open document, as its downloaded project holds them. */
async function sourceRows(studio: Studio): Promise<SourceRow[]> {
  return (await downloadProject(studio)).source;
}

/** The values of `columns` in each row, so a whole row list compares in one assertion. */
function table(rows: SourceRow[], columns: string[] = COLUMNS): Value[][] {
  return rows.map((row) => columns.map((column) => row[column] ?? null));
}

function ids(rows: SourceRow[]): Value[] {
  return rows.map((row) => row._rowId);
}

/** `PLACES` with `block` written over the cells from `row` (from 0) and `column`. */
function withBlock(row: number, column: number, block: Value[][]): Value[][] {
  const next = PLACES.map((values) => [...values]);
  for (const [r, values] of block.entries())
    for (const [c, value] of values.entries()) {
      next[row + r] ??= [null, null, null, null];
      next[row + r][column + c] = value;
    }
  return next;
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function notice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

/** The names of the selected cells, in grid order. */
function selectedNames(studio: Studio): string[] {
  return studio
    .getByRole('grid', { name: 'Data editor', exact: true })
    .getByRole('gridcell', { selected: true })
    .elements()
    .map((element) => element.getAttribute('aria-label') ?? '');
}

/** Clicks the cell at `from`, then Shift+clicks `to`. */
async function selectRange(
  studio: Studio,
  from: [column: string, row: number],
  to: [column: string, row: number],
) {
  await cell(studio, ...from).click();
  await cell(studio, ...to).click({ modifiers: ['Shift'] });
}

/** Pastes `text` into the grid with the cell at `column` and `row` selected. */
async function pasteAt(studio: Studio, column: string, row: number, text: string) {
  await cell(studio, column, row).click();
  await paste(await cell(studio, column, row).findElement(), text);
}

test('the grid is one Data editor with a header per column, a name on each cell and only the rows near the viewport', async () => {
  const lines = Array.from({ length: 20_000 }, (_, i) => `P${i + 1},${i + 1},n${i + 1}`);
  const project = tableProject(importDelimited(['Place,Rate,Note', ...lines].join('\n')));
  const studio = await renderStudio({ hash: '#/data', project });
  const editor = studio.getByRole('grid', { name: 'Data editor', exact: true });
  await expectCell(studio, 'Place', 1, 'P1');
  await expect.poll(() => editor.elements().length).toBe(1);
  await expect.poll(() => editor.getByRole('columnheader').elements().length).toBe(4);
  for (const column of ['Place', 'Rate', 'Note'])
    await expect.element(columnButton(editor, column)).toBeVisible();
  await expect.element(cell(studio, 'Note', 1)).toBeVisible();
  await expect.element(cell(studio, 'Place', 20_000)).not.toBeInTheDocument();
  const rendered = editor.getByRole('row').elements().length;
  expect(rendered).toBeGreaterThan(1);
  expect(rendered).toBeLessThan(200);
});

test('click then Shift+click selects the block between the cells, the clicked cell keeps focus and a plain click collapses it', async () => {
  const studio = await openPlaces();
  await selectRange(studio, ['Place', 2], ['Rate', 4]);
  await expect
    .poll(() => selectedNames(studio))
    .toEqual([
      'Place, row 2',
      'Rate, row 2',
      'Place, row 3',
      'Rate, row 3',
      'Place, row 4',
      'Rate, row 4',
    ]);
  await expect.element(cell(studio, 'Rate', 4)).toHaveFocus();

  await cell(studio, 'Count', 7).click();
  await expect.poll(() => selectedNames(studio)).toEqual(['Count, row 7']);
  await expect.element(cell(studio, 'Count', 7)).toHaveFocus();
});

test('Shift+arrow keys extend the selection from the cell and an arrow key moves focus and collapses it', async () => {
  const studio = await openPlaces();
  await cell(studio, 'Rate', 2).click();
  await studio.userEvent.keyboard('{Shift>}{ArrowDown}{ArrowDown}{ArrowRight}{/Shift}');
  await expect
    .poll(() => selectedNames(studio))
    .toEqual([
      'Rate, row 2',
      'Note, row 2',
      'Rate, row 3',
      'Note, row 3',
      'Rate, row 4',
      'Note, row 4',
    ]);
  await expect.element(cell(studio, 'Note', 4)).toHaveFocus();

  await studio.userEvent.keyboard('{ArrowDown}');
  await expect.element(cell(studio, 'Note', 5)).toHaveFocus();
  await expect.poll(() => selectedNames(studio)).toEqual(['Note, row 5']);
});

const AMOUNTS = [
  'Place,Amount,Note',
  'Alder,"1.234,5",a1',
  'Birch,"2.345,6",b1',
  'Cedar,"3.456,7",c1',
].join('\n');

test('copying a 2 by 3 range puts the tab-separated text as shown in the column format on the clipboard', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, AMOUNTS);
  await expectCell(studio, 'Amount', 1, '1.234,5');
  await selectRange(studio, ['Place', 1], ['Note', 2]);
  expect(copy(await cell(studio, 'Note', 2).findElement())).toBe(
    'Alder\t1.234,5\ta1\nBirch\t2.345,6\tb1',
  );
});

test('copying one cell puts its text alone on the clipboard', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, AMOUNTS);
  await cell(studio, 'Amount', 2).click();
  expect(copy(await cell(studio, 'Amount', 2).findElement())).toBe('2.345,6');
});

test('a hidden column stays in the grid and in a copy of the range across it', async () => {
  const shown = tableProject(importDelimited(AMOUNTS));
  // A column the table shows cannot be hidden, so the table leaves Note out, as it would first.
  const spec = shown.spec as TableSpec;
  const project = {
    ...shown,
    spec: { ...spec, columns: spec.columns.filter(({ key }) => key !== 'Note') },
    columns: { ...shown.columns, Note: { ...shown.columns?.Note, hidden: true } },
  };
  const studio = await renderStudio({ hash: '#/data', project });
  await expectCell(studio, 'Note', 1, 'a1');
  await selectRange(studio, ['Amount', 1], ['Note', 2]);
  expect(copy(await cell(studio, 'Note', 2).findElement())).toBe('1.234,5\ta1\n2.345,6\tb1');
});

test('pasting a 3 by 4 block writes all 12 cells as one undo step', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  const block: Value[][] = [
    ['P1', 1.5, 'n1', 11],
    ['P2', 2.5, 'n2', 22],
    ['P3', 3.5, 'n3', 33],
  ];
  await pasteAt(studio, 'Place', 2, block.map((row) => row.join('\t')).join('\n'));
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Paste 12 cells');
  const after = await sourceRows(studio);
  expect(table(after)).toEqual(withBlock(1, 0, block));
  expect(ids(after)).toEqual(ids(before));

  await undoButton(studio).click();
  expect(await sourceRows(studio)).toEqual(before);
});

test('a block pasted past the last row adds rows with new identities', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  const block: Value[][] = [
    ['X1', 1],
    ['X2', 2],
    ['X3', 3],
  ];
  await pasteAt(studio, 'Place', 7, block.map((row) => row.join('\t')).join('\n'));
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Paste 6 cells');
  const after = await sourceRows(studio);
  expect(table(after)).toEqual(withBlock(6, 0, block));
  expect(ids(after).slice(0, 8)).toEqual(ids(before));
  expect(ids(before)).not.toContain(ids(after)[8]);
  expect(ids(after)[8]).toBeTruthy();
});

test('a block pasted past the last column adds a "Column 5" column holding it', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await pasteAt(studio, 'Count', 2, '1\tx\n2\ty');
  await expect.element(columnButton(studio, 'Column 5')).toBeVisible();
  const after = await sourceRows(studio);
  expect(table(after, [...COLUMNS, 'Column 5'])).toEqual(
    withBlock(1, 3, [
      [1, 'x'],
      [2, 'y'],
    ]).map((row) => Array.from({ length: 5 }, (_, i) => row[i] ?? null)),
  );
  expect(ids(after)).toEqual(ids(before));
});

test('a block with one unreadable value is refused whole with the cell sentence', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await pasteAt(studio, 'Rate', 2, '6.1\tz9\n7.x\tz8');
  await expect
    .element(
      notice(studio).getByText(
        '“7.x” is not a number in Rate. Correct the value or read Rate as text.',
        {
          exact: true,
        },
      ),
    )
    .toBeVisible();
  expect(await sourceRows(studio)).toEqual(before);
});

test('a paste that would take the data past 20,000 rows is refused and changes nothing', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await pasteAt(studio, 'Place', 1, Array.from({ length: 20_001 }, (_, i) => `r${i}`).join('\n'));
  await expect
    .element(notice(studio).getByText('Studio accepts up to 20,000 rows.', { exact: true }))
    .toBeVisible();
  expect(await sourceRows(studio)).toEqual(before);
});

test('text copied from Excel, with \\r\\n lines and a trailing newline, pastes the same block and no extra row', async () => {
  const studio = await openPlaces();
  await pasteAt(studio, 'Place', 3, 'S1\t1.1\r\nS2\t2.2\r\n');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Paste 4 cells');
  expect(table(await sourceRows(studio))).toEqual(
    withBlock(2, 0, [
      ['S1', 1.1],
      ['S2', 2.2],
    ]),
  );
});

test('Enter opens a cell editor with the cell text, and Enter commits it as "Edit Rate, row 6"', async () => {
  const studio = await openPlaces();
  await cell(studio, 'Rate', 6).click();
  await studio.userEvent.keyboard('{Enter}');
  const editor = studio.getByRole('textbox', { name: 'Rate, row 6', exact: true });
  await expect.element(editor).toHaveValue('8.1');
  await editor.fill('9.2');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(editor).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 6, '9.2');
  await expect.element(cell(studio, 'Rate', 6)).toHaveFocus();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Edit Rate, row 6');
  expect(table(await sourceRows(studio))).toEqual(withBlock(5, 1, [[9.2]]));
});

test('typing on a selected cell opens its editor starting with what was typed', async () => {
  const studio = await openPlaces();
  await cell(studio, 'Rate', 2).click();
  await studio.userEvent.keyboard('7');
  await expect
    .element(studio.getByRole('textbox', { name: 'Rate, row 2', exact: true }))
    .toHaveValue('7');
});

test('Escape closes the editor and restores the cell', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await cell(studio, 'Rate', 6).click();
  await studio.userEvent.keyboard('{Enter}');
  const editor = studio.getByRole('textbox', { name: 'Rate, row 6', exact: true });
  await editor.fill('9.2');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(editor).not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 6, '8.1');
  await expect.element(cell(studio, 'Rate', 6)).toHaveFocus();
  expect(await sourceRows(studio)).toEqual(before);
});

test('Tab moves focus to the cell on the right', async () => {
  const studio = await openPlaces();
  await cell(studio, 'Rate', 3).click();
  await studio.userEvent.keyboard('{Tab}');
  await expect.element(cell(studio, 'Note', 3)).toHaveFocus();
});

test('Delete on a range clears it as "Clear 4 cells" and leaves the cells around it', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await selectRange(studio, ['Rate', 2], ['Note', 3]);
  await studio.userEvent.keyboard('{Delete}');
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Clear 4 cells');
  expect(table(await sourceRows(studio))).toEqual(
    withBlock(1, 1, [
      [null, null],
      [null, null],
    ]),
  );

  await undoButton(studio).click();
  expect(await sourceRows(studio)).toEqual(before);
});

test('deleting a selected range of rows from the row menu removes them as "Delete 3 rows"', async () => {
  const studio = await openPlaces();
  const before = await sourceRows(studio);
  await selectRange(studio, ['Rate', 2], ['Rate', 4]);
  await studio
    .getByRole('grid', { name: 'Data editor', exact: true })
    .getByRole('button', { name: 'Row 4. Open row menu', exact: true })
    .click();
  await studio
    .getByRole('menu')
    .getByRole('menuitem', { name: 'Delete 3 rows', exact: true })
    .click();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Delete 3 rows');
  expect(await sourceRows(studio)).toEqual([before[0], ...before.slice(4)]);
});

test('on a phone a tap selects a cell, a double tap edits it and only the grid scrolls sideways', async () => {
  const studio = await openPlaces(PHONE);
  await cell(studio, 'Rate', 2).click();
  await expect.poll(() => selectedNames(studio)).toEqual(['Rate, row 2']);

  await cell(studio, 'Rate', 3).dblClick();
  await expect
    .element(studio.getByRole('textbox', { name: 'Rate, row 3', exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');

  const editor = await studio.getByRole('grid', { name: 'Data editor', exact: true }).findElement();
  expect(editor.scrollWidth).toBeGreaterThan(editor.clientWidth);
  expect(
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  ).toBeLessThanOrEqual(1);
});
