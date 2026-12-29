import type { TableSpec } from '@opendata-ai/openchart-core';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { describe, expect, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { copy, paste } from '../../test/clipboard';
import {
  choose,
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
import { pressSample } from '../../test/visualize-step';
import {
  openPickerFor,
  region,
  useButton,
} from '../visualize/chart-type/geography-picker.test-support';
import { openPlaces } from './data.test-support';

const OBSERVATIONS = 'country,value,code\nJapan,84.7,001\nBrazil,75.8,002';

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

test('creating a chart from pasted branch visits shows its drawing beside the editable rows until Undo', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const branches = 'Branch,Visits\nLake,3200\nCentral,8700\nHill,4200\nValley,6700\nWest,3500';
  await studio.getByRole('textbox', { name: 'Your data', exact: true }).fill(branches);
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  const figure = studio.getByRole('figure', { name: 'Current chart' });
  await expect.element(figure).toMatchTextContent(/^Visits by Branch\.$/);
  const drawing = figure.getByRole('img', { name: 'Bar chart', exact: true });
  await expect.element(drawing).toBeVisible();
  const src = drawing.element().getAttribute('src') ?? '';
  const svg = new DOMParser().parseFromString(
    decodeURIComponent(src.slice(src.indexOf(',') + 1)),
    'image/svg+xml',
  );
  expect(Array.from(svg.getElementsByTagName('text'), (label) => label.textContent)).toEqual([
    '0',
    '5k',
    'Lake',
    'Central',
    'Hill',
    'Valley',
    'West',
    '3.2k',
    '8.7k',
    '4.2k',
    '6.7k',
    '3.5k',
  ]);
  await expectCell(studio, 'Branch', 2, 'Central');
  await expectCell(studio, 'Visits', 2, '8700');

  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(figure).toMatchTextContent(/^Table$/);
  await expect.element(drawing).not.toBeInTheDocument();
});

test('Data swaps the plotted and available years when the author changes Values', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421');
  const figure = studio.getByRole('figure', { name: 'Current chart' });
  await expect.element(figure).toMatchTextContent(/^2023 by State\. 2024 is available\.$/);
  await studio.getByRole('button', { name: 'Choose chart type', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', selected: true }))
    .toBeVisible();
  await choose(studio, 'Values', '2024');
  await studio.getByRole('button', { name: 'Back', exact: true }).click();
  await expect.element(figure).toMatchTextContent(/^2024 by State\. 2023 is available\.$/);
});

test('Data names a map by its color column and place column, as it names a chart', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421');
  await useButton(studio, 'US states').click();
  await expect.element(region(studio, 'Utah: 91,750')).toBeVisible();
  await studio.getByRole('button', { name: 'Back', exact: true }).click();
  await expect
    .element(studio.getByRole('figure', { name: 'Current chart' }))
    .toMatchTextContent(/^2023 by State\. 2024 is available\.$/);
});

test('editing a source cell updates the chart preview', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, OBSERVATIONS);
  await editCell(studio, 'value', 1, '90.5');
  await goToStep(studio, 'Visualize');
  await expect
    .element(preview(studio).getByRole('gridcell', { name: '90.5', exact: true }))
    .toBeVisible();
});

test('reading a code column as Number refuses its leading zeros and keeps the codes', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, OBSERVATIONS);
  await readAs(studio, 'code', 'Number');
  const notice = studio
    .getByRole('region', { name: 'code column error', exact: true })
    .getByRole('status');
  await expect
    .element(notice.getByText("Some code values aren't numbers", { exact: true }))
    .toBeVisible();
  await expect
    .element(notice.getByText('“001” and others would become empty.', { exact: true }))
    .toBeVisible();
  await expectCell(studio, 'code', 1, '001');
  await expectCell(studio, 'code', 2, '002');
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
  const samples = studio.getByRole('group', { name: 'Open a separate sample' });
  const tile = samples.getByRole('button', { name: 'A clear comparison', exact: true });
  const header = studio.getByRole('button', { name: 'Open a separate sample', exact: true });
  await expect.element(header).toHaveAttribute('aria-expanded', 'false');
  await header.click();
  await expect.element(tile).toBeVisible();
  (await header.findElement()).focus();
  await studio.userEvent.tab();
  await studio.userEvent.tab();
  await expect.element(tile).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('tablist', { name: 'Visualize' })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: `${sample}, document menu` }))
    .toBeVisible();
  expect(location.hash.split('/')[2]).not.toBe(original.split('/')[2]);
  history.back();
  await expect.poll(() => location.hash).toBe(original);
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();
  await expectCell(studio, 'revenue', 1, '280');
});

test('choosing two samples before the first saves creates only the first sample', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const release = await holdChartWrites();
  try {
    await pressSample(studio, 'A clear comparison');
    await studio.getByRole('button', { name: 'A geographic lens', exact: true }).click();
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
  const project = pastedProject(dataTable(csvParse(['Place,Rate,Note', ...lines].join('\n'))));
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
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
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
  const shown = pastedProject(dataTable(csvParse(AMOUNTS)));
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
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
  const before = await sourceRows(studio);
  await pasteAt(studio, 'Rate', 2, '6.1\tz9\n7.x\tz8');
  const warning = grid(studio).getByRole('status');
  await expect.element(warning.getByText("Paste didn't fit Rate", { exact: true })).toBeVisible();
  await expect
    .element(
      warning.getByText(
        "“7.x” in row 3 isn't a number. Rate is plotted as numbers, so enter a number.",
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(await sourceRows(studio)).toEqual(before);
});

test('a paste that would take the data past 20,000 rows is refused and changes nothing', async () => {
  const studio = await openPlaces(PLACE_DATA);
  const before = await sourceRows(studio);
  await pasteAt(studio, 'Place', 1, Array.from({ length: 20_001 }, (_, i) => `r${i}`).join('\n'));
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('These rows would exceed the 20,000-row limit.', { exact: true }),
    )
    .toBeVisible();
  expect(await sourceRows(studio)).toEqual(before);
});

test('text copied from Excel, with \\r\\n lines and a trailing newline, pastes the same block and no extra row', async () => {
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
  await cell(studio, 'Rate', 2).click();
  await studio.userEvent.keyboard('7');
  await expect
    .element(studio.getByRole('textbox', { name: 'Rate, row 2', exact: true }))
    .toHaveValue('7');
});

test('Escape closes the editor and restores the cell', async () => {
  const studio = await openPlaces(PLACE_DATA);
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

test('leaving Data by the address with typed text open keeps the text in a notice', async () => {
  const project = pastedProject(dataTable(csvParse(PLACE_DATA)));
  const studio = await renderStudio({ hash: '#/data', project });
  await cell(studio, 'Rate', 6).dblClick();
  await studio.getByRole('textbox', { name: 'Rate, row 6', exact: true }).fill('9.2');
  location.hash = location.hash.replace(/data$/, 'visualize/refine');
  await expect.element(grid(studio)).not.toBeInTheDocument();
  await expect
    .poll(
      () =>
        studio
          .getByRole('region', { name: 'Notification', exact: true })
          .getByRole('status')
          .query()?.textContent,
    )
    .toBe("“9.2” in Rate wasn't saved.Go back to Data and edit row 6 again.");
});

test('closing the page asks first only while a cell holds uncommitted text', async () => {
  const asksToStay = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const project = pastedProject(dataTable(csvParse(PLACE_DATA)));
  const studio = await renderStudio({ hash: '#/data', project });
  await cell(studio, 'Rate', 6).dblClick();
  const editor = studio.getByRole('textbox', { name: 'Rate, row 6', exact: true });
  await expect.element(editor).toHaveValue('8.1');
  expect(asksToStay()).toBe(false);
  await editor.fill('9.2');
  expect(asksToStay()).toBe(true);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(editor).not.toBeInTheDocument();
  expect(asksToStay()).toBe(false);
});

test('Tab moves focus to the cell on the right', async () => {
  const studio = await openPlaces(PLACE_DATA);
  await cell(studio, 'Rate', 3).click();
  await studio.userEvent.keyboard('{Tab}');
  await expect.element(cell(studio, 'Note', 3)).toHaveFocus();
});

test('Delete on a range clears it as "Clear 4 cells" and leaves the cells around it', async () => {
  const studio = await openPlaces(PLACE_DATA);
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
  const studio = await openPlaces(PLACE_DATA);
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

/** The Data grid's lane: the chart catches up with edits made while the canvas is hidden. */
describe('edits made on the Data step while the canvas is hidden', () => {
  const OBSERVATIONS = 'country,value\nJapan,84.7\nBrazil,75.8';

  function previewCell(studio: Studio, text: string) {
    return preview(studio).getByRole('gridcell', { name: text, exact: true });
  }

  test('a chart opened on the Data step shows each edit made there once Visualize is shown', async () => {
    const project = pastedProject(dataTable(csvParse(OBSERVATIONS)));
    const studio = await renderStudio({ hash: '#/data', project });
    await editCell(studio, 'value', 1, '90.5');
    await goToStep(studio, 'Visualize');
    await expect.element(previewCell(studio, '90.5')).toBeVisible();

    await goToStep(studio, 'Data');
    await editCell(studio, 'value', 1, '91.5');
    await goToStep(studio, 'Visualize');
    await expect.element(previewCell(studio, '91.5')).toBeVisible();
    await expect.element(previewCell(studio, '90.5')).not.toBeInTheDocument();
  });
});

test('choosing Table from the suggested types keeps the pasted school years in the same chart', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio
    .getByRole('textbox', { name: 'Your data' })
    .fill(
      'census_year,school_year,austin_enrollment,dallas_enrollment\n2023,2023-24,72830,139246\n2024,2024-25,72272,139802',
    );
  await studio.getByRole('button', { name: 'Create chart' }).click();
  const undo = undoButton(studio);
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Line');
  const dataRoute = location.hash;
  const original = await downloadProject(studio);
  const suggestions = studio.getByRole('grid', { name: 'Suggested for your data' });
  await expect.element(suggestions).toBeVisible();
  expect(
    suggestions
      .getByRole('row')
      .elements()
      .map((row) => row.getAttribute('aria-label')),
  ).toEqual(['Line', 'Area', 'Table']);
  await expect
    .element(suggestions.getByRole('row', { selected: true }))
    .toHaveAccessibleName('Line');
  await expect
    .element(studio.getByRole('button', { name: 'Open a separate sample' }))
    .toHaveAttribute('aria-expanded', 'false');
  await suggestions.getByRole('row', { name: 'Table' }).click();
  await expect.element(preview(studio).getByRole('grid')).toBeVisible();
  expect(location.hash).toBe(dataRoute.replace(/data$/, 'visualize/chart-type'));
  const table = await downloadProject(studio);
  expect(table.chartType).toBe('table');
  expect(table.source).toEqual(original.source);
  expect(table.spec.data).toEqual(original.source);
  expect(table.spec.columns.map(({ key }: { key: string }) => key)).toEqual([
    'census_year',
    'school_year',
    'austin_enrollment',
    'dallas_enrollment',
  ]);
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Table');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(original);
});

test('text-only columns offer a table without replacing the rows or adding history', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio
    .getByRole('textbox', { name: 'Your data' })
    .fill('School,City\nEast,Austin\nWest,Dallas');
  await studio.getByRole('button', { name: 'Create chart' }).click();
  const suggestions = studio.getByRole('grid', { name: 'Suggested for your data' });
  await expect.element(suggestions).toBeVisible();
  expect(
    suggestions
      .getByRole('row')
      .elements()
      .map((row) => row.getAttribute('aria-label')),
  ).toEqual(['Table']);
  const original = await downloadProject(studio);
  await suggestions.getByRole('row', { name: 'Table' }).click();
  await expect.element(preview(studio).getByRole('grid')).toBeVisible();
  await expect.element(undoButton(studio)).toBeDisabled();
  expect(await downloadProject(studio)).toEqual(original);
});
