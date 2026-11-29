/**
 * The table bar's "First row is header" switch and "Swap rows and columns" button with a chart
 * on the old columns: the chart keeps its type, its fields are chosen again for the new headings
 * with a notice, and one undo restores the headings, the fields and the chart together.
 */

import { expect, test } from 'vitest';
import { importDelimited } from '../../core/document';
import { tableProject } from '../../core/new-chart';
import type { StudioProject } from '../../core/project';
import { downloadProject, goToStep, type Studio } from '../../test/data-step';
import { after, counter } from '../../test/fixtures/broken-recipe';
import {
  headerRowSwitch,
  notification,
  setHeaderRow,
  swapRowsAndColumns,
} from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const NOTICE = "The chart's fields were chosen again for the new headings.";

/** A pasted table, drawn as the table chart it starts as. */
function pasted(text: string): StudioProject {
  return tableProject(importDelimited(text, counter('r')));
}

/** `pasted(text)` drawn as Lines of `y` by `x`. */
function lines(text: string, x: string, y: string): StudioProject {
  return after(pasted(text), 'chartType.compose', {
    type: 'line',
    roles: { x, y, series: '', end: '' },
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

const YEAR_VALUE = 'year,value\n2019,1\n2020,2\n2021,3';

test('turning the header row off keeps the line chart, chooses its fields again and says so', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: lines(YEAR_VALUE, 'year', 'value'),
  });
  expect(lineFields(await downloadProject(studio))).toEqual({
    chartType: 'line',
    x: 'year',
    y: 'value',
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
    project: lines(YEAR_VALUE, 'year', 'value'),
  });
  const before = await downloadProject(studio);

  await setHeaderRow(studio, false);
  await undoButton(studio).click();
  await expect.element(headerRowSwitch(studio)).toBeChecked();
  const restored = await downloadProject(studio);
  expect(lineFields(restored)).toEqual({ chartType: 'line', x: 'year', y: 'value' });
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
  const wide = 'year,Apple,Microsoft\n2019,260,126\n2020,274,143\n2021,365,168';
  const studio = await renderStudio({ hash: '#/data', project: lines(wide, 'year', 'Apple') });
  const before = await downloadProject(studio);

  await goToStep(studio, 'Data');
  await swapRowsAndColumns(studio);
  await expect.element(notification(studio).getByText(NOTICE, { exact: true })).toBeVisible();
  await expect.element(undoButton(studio)).toHaveAccessibleDescription('Swap rows and columns');
  const swapped = await downloadProject(studio);
  expect(swapped.sourceReading).toEqual({ headerRow: true, transposed: true });
  expect(lineFields(swapped)).toEqual({ chartType: 'line', x: 'year', y: '2019' });

  await undoButton(studio).click();
  const restored = await downloadProject(studio);
  expect(lineFields(restored)).toEqual({ chartType: 'line', x: 'year', y: 'Apple' });
  expect(restored.source).toEqual(before.source);
});
