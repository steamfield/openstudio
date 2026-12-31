/**
 * The table bar's "First row is header" switch and "Swap rows and columns" button with a chart
 * on the old columns: the chart keeps its type, its fields are chosen again for the new headings
 * with a notice, and one undo restores the headings, the fields and the chart together.
 */

import type { StudioProject } from '@openstudio/core/project';
import { after } from '@openstudio/core/test/fixtures/broken-recipe';
import { finishedLine, finishedTable } from '@openstudio/core/test/generate/data-changes';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { expect, test } from 'vitest';
import { downloadProject, goToStep, preview, type Studio } from '../../test/data-step';
import {
  headerRowSwitch,
  notification,
  setHeaderRow,
  swapRowsAndColumns,
} from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';
import { chooseTable } from './choose-table.test-support';

const NOTICE = "The chart's fields were chosen again for the new headings.";

/** A pasted table, drawn as the table chart it starts as. */
function pasted(text: string): StudioProject {
  return pastedProject(dataTable(csvParse(text)));
}

/** `pasted(text)` drawn as Lines of `y` by `x`. */
function lines(text: string, x: string, y: string): StudioProject {
  return after(pasted(text), 'chartType.choose', {
    type: 'line',
    assignment: { labels: [x], values: [y] },
  });
}

/** What the downloaded project says about the chart: its type and the fields of x and y. */
function lineFields(file: {
  chartType: string;
  spec: { encoding: { x: { field: string }; y: { field: string } } };
}) {
  const { x, y } = file.spec.encoding;
  return { chartType: file.chartType, x: x.field, y: y.field };
}

/** The key of each column a table chart shows, in order. */
function tableColumns(file: { spec: { columns: { key: string }[] } }): string[] {
  return file.spec.columns.map((column) => column.key);
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

/**
 * A file whose first row is data, imported with the header on, so its headings are the first
 * row's values. With the header off, "Column 1" reads as dates and "Column 2" as numbers.
 */
const FIRST_ROW_DATA = '2018-01-01,5.5\n2019-01-01,1\n2020-01-01,2\n2021-01-01,3';

test('turning the header row off keeps the line chart, chooses its fields again and says so', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: lines(FIRST_ROW_DATA, '2018-01-01', '5.5'),
  });
  expect(lineFields(await downloadProject(studio))).toEqual({
    chartType: 'line',
    x: '2018-01-01',
    y: '5.5',
  });

  await setHeaderRow(studio, false);
  await expect.element(notification(studio).getByText(NOTICE, { exact: true })).toBeVisible();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read the first row as data');
  const file = await downloadProject(studio);
  expect(lineFields(file)).toEqual({ chartType: 'line', x: 'Column 1', y: 'Column 2' });
  expect(file.sourceReading).toEqual({ headerRow: false, transposed: false });
});

test('one undo after turning the header row off restores the headings, the fields and the chart', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: lines(FIRST_ROW_DATA, '2018-01-01', '5.5'),
  });
  const before = await downloadProject(studio);

  await setHeaderRow(studio, false);
  await undoButton(studio).click();
  await expect.element(headerRowSwitch(studio)).toBeChecked();
  const restored = await downloadProject(studio);
  expect(lineFields(restored)).toEqual({ chartType: 'line', x: '2018-01-01', y: '5.5' });
  expect(restored.source).toEqual(before.source);
  expect(restored.spec.data).toEqual(before.spec.data);
  expect(restored.columns).toEqual(before.columns);
});

test('with a table chart, turning the header row off keeps every column and one undo restores them', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: pasted('year,value,note\n2019,1,a\n2020,2,b'),
  });
  const before = await downloadProject(studio);
  expect(tableColumns(before)).toEqual(['year', 'value', 'note']);

  await setHeaderRow(studio, false);
  await expect.element(notification(studio).getByText(NOTICE, { exact: true })).toBeVisible();
  const file = await downloadProject(studio);
  expect(file.chartType).toBe('table');
  expect(tableColumns(file)).toEqual(['Column 1', 'Column 2', 'Column 3']);

  await undoButton(studio).click();
  await expect.element(headerRowSwitch(studio)).toBeChecked();
  const restored = await downloadProject(studio);
  expect(tableColumns(restored)).toEqual(['year', 'value', 'note']);
  expect(restored.spec.data).toEqual(before.spec.data);
});

test('swapping rows and columns with a line chart on the old columns chooses its fields again', async () => {
  const wide = 'quarter,Apple,Microsoft\nQ1,260,126\nQ2,274,143\nQ3,365,168';
  const studio = await renderStudio({ hash: '#/data', project: lines(wide, 'quarter', 'Apple') });
  const before = await downloadProject(studio);

  await goToStep(studio, 'Data');
  await swapRowsAndColumns(studio);
  await expect.element(notification(studio).getByText(NOTICE, { exact: true })).toBeVisible();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Swap rows and columns');
  const swapped = await downloadProject(studio);
  expect(swapped.sourceReading).toEqual({ headerRow: true, transposed: true });
  expect(lineFields(swapped)).toEqual({ chartType: 'line', x: 'quarter', y: 'Q1' });

  await undoButton(studio).click();
  const restored = await downloadProject(studio);
  expect(lineFields(restored)).toEqual({ chartType: 'line', x: 'quarter', y: 'Apple' });
  expect(restored.source).toEqual(before.source);
});

test.each([false, true])(
  'A finished line keeps its design when headings change (swap %s)',
  async (swap) => {
    const studio = await renderStudio({ hash: '#/data', project: finishedLine(swap) });
    const before = await downloadProject(studio);
    if (swap) await swapRowsAndColumns(studio);
    else await setHeaderRow(studio, false);
    const changed = await downloadProject(studio);
    const { encoding, annotations, ...design } = before.spec;
    const [x, y] = swap ? ['Quarter', 'Q1'] : ['Column 1', 'Column 2'];
    expect(changed.spec).toEqual({
      ...design,
      data: changed.source,
      fields: changed.sourceFields,
      annotations: [annotations[0]],
      encoding: {
        ...encoding,
        x: { ...encoding.x, field: x },
        y: { ...encoding.y, field: y },
        tooltip: swap
          ? [encoding.tooltip[0]]
          : encoding.tooltip.map((channel: { field: string }, index: number) => ({
              ...channel,
              field: [x, y][index],
            })),
      },
    });
    await expect
      .element(notification(studio))
      .toHaveTextContent(
        swap
          ? `${NOTICE} Removes the note “First quarter”. Removes the tooltip field East.Undo this change`
          : `${NOTICE}Undo this change`,
      );
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription(swap ? 'Swap rows and columns' : 'Read the first row as data');
    await goToStep(studio, 'Visualize');
    await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
    await undoButton(studio).click();
    expect(await downloadProject(studio)).toEqual(before);
  },
);

test('A header change keeps table layout and formats by column position', async () => {
  const studio = await renderStudio({ hash: '#/data', project: finishedTable() });
  const before = await downloadProject(studio);
  await setHeaderRow(studio, false);
  const next = await downloadProject(studio);
  const columns = before.spec.columns.map((column: object, index: number) => ({
    ...column,
    key: `Column ${index + 1}`,
    label: `Column ${index + 1}`,
  }));
  expect(next.spec).toEqual({
    ...before.spec,
    sort: { column: 'Column 2', direction: 'desc' },
    columns,
    data: next.source,
    fields: next.sourceFields,
  });
  expect(next.sourceColumns).toEqual(columns);
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Read the first row as data');
  await undoButton(studio).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('a swap mixing dates and amounts explains how to keep every value in Table', async () => {
  const project = after(
    pasted('Region,Sales,Opened\nNorth,45,2019-03-01\nSouth,51,2017-06-15\nEast,82,2021-01-20'),
    'chartType.choose',
    { type: 'bar', assignment: { labels: ['Region'], values: ['Sales'] } },
  );
  const studio = await renderStudio({ hash: '#/data', project });
  const before = await downloadProject(studio);
  await swapRowsAndColumns(studio);
  await expect
    .element(notification(studio).getByRole('status'))
    .toHaveTextContent(
      'Swapping rows and columns leaves no numeric Values.Choose Table in Chart type, then swap rows and columns.',
    );
  expect(await downloadProject(studio)).toEqual(before);
  await chooseTable(studio);
  await swapRowsAndColumns(studio);
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Swap rows and columns');
  const swapped = await downloadProject(studio);
  expect(
    swapped.source.map(({ Region, North, South, East }: Record<string, unknown>) => [
      Region,
      North,
      South,
      East,
    ]),
  ).toEqual([
    ['Sales', '45', '51', '82'],
    ['Opened', '2019-03-01', '2017-06-15', '2021-01-20'],
  ]);
});
