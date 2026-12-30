/** Repeat recovery availability and cleanup on each refusal surface. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { tableProject } from '@openstudio/core/new-chart';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { downloadProject, goToTab, importData } from '../test/data-step';
import { editCell } from '../test/grid';
import { renderStudio } from '../test/studio';

const repeats = '1 category repeats. Sum them, average them, or show a table.';

// Authored inline calculate transform makes Value absent from source, the refusal branch under test.
function calculatedChart(mark: 'bar' | 'line', repeated = true): ChartSpec {
  const base = {
    data: [
      { Region: 'North', Company: 'A', Base: 10 },
      { Region: repeated ? 'North' : 'East', Company: 'B', Base: 20 },
      { Region: 'South', Company: 'A', Base: 30 },
    ],
    transform: [{ calculate: { op: '*', field: 'Base', value: 2 }, as: 'Value' }],
    chrome: { title: 'Calculated regional values' },
  } satisfies Pick<ChartSpec, 'data' | 'transform' | 'chrome'>;
  if (mark === 'line')
    return {
      ...base,
      mark: 'line',
      encoding: {
        x: { field: 'Region', type: 'ordinal' },
        y: { field: 'Value', type: 'quantitative' },
        color: { field: 'Company', type: 'nominal' },
      },
    };
  return {
    ...base,
    mark: 'bar',
    encoding: {
      x: { field: 'Region', type: 'nominal' },
      y: { field: 'Value', type: 'quantitative' },
    },
  };
}

test('a calculated Value offers only Show a table on the tab as one undoable edit', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/chart-type',
    project: newProject(calculatedChart('line')),
  });
  const before = await downloadProject(studio);
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect.element(alert.getByText(repeats, { exact: true })).toBeVisible();
  await expect.element(alert.getByRole('button')).toHaveLength(1);
  await expect.element(alert.getByRole('button')).toHaveAccessibleName('Show a table');
  for (const name of ['Sum', 'Average'])
    await expect.element(alert.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await alert.getByRole('button', { name: 'Show a table', exact: true }).click();
  await expect.element(alert).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
  const after = await downloadProject(studio);
  expect(after.chartType).toBe('table');
  expect(after.source).toEqual(before.source);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show a table');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
});

test('a calculated Value offers only Show a table on the canvas as one undoable edit', async () => {
  const studio = await renderStudio({ project: newProject(calculatedChart('bar')) });
  const before = await downloadProject(studio);
  const canvas = studio.getByRole('main', { name: 'Canvas', exact: true });
  await expect.element(canvas.getByText(repeats, { exact: true })).toBeVisible();
  const fixes = canvas.getByRole('button', { name: /^(Sum|Average|Show a table)$/ });
  await expect.element(fixes).toHaveLength(1);
  await expect.element(fixes).toHaveAccessibleName('Show a table');
  for (const name of ['Sum', 'Average'])
    await expect.element(canvas.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await canvas.getByRole('button', { name: 'Show a table', exact: true }).click();
  await expect.element(canvas.getByRole('alert')).not.toBeInTheDocument();
  const after = await downloadProject(studio);
  expect(after.chartType).toBe('table');
  expect(after.source).toEqual(before.source);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show a table');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
  await expect.element(canvas.getByText(repeats, { exact: true })).toBeVisible();
});

test('a calculated Value offers only Show a table in the Data notice with the refused edit', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: newProject(calculatedChart('bar', false)),
  });
  const before = await downloadProject(studio);
  await editCell(studio, 'Region', 2, 'North');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByText('1 category repeats.', { exact: true })).toBeVisible();
  await expect
    .element(notice.getByText('Sum them, average them, or show a table.', { exact: true }))
    .toBeVisible();
  await expect
    .element(notice.getByRole('button', { name: /^(Sum|Average|Show a table)$/ }))
    .toHaveLength(1);
  await expect
    .element(notice.getByRole('button', { name: 'Show a table', exact: true }))
    .toBeVisible();
  await expect.element(notice.getByRole('button')).toHaveLength(2);
  await expect
    .element(notice.getByRole('button', { name: 'Dismiss notification', exact: true }))
    .toBeVisible();
  for (const name of ['Sum', 'Average'])
    await expect.element(notice.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await notice.getByRole('button', { name: 'Show a table', exact: true }).click();
  await expect.element(notice).not.toBeInTheDocument();
  const after = await downloadProject(studio);
  expect(after.chartType).toBe('table');
  expect(after.source).toEqual([
    before.source[0],
    { ...before.source[1], Region: 'North' },
    before.source[2],
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show a table');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
});

test('Sum clears a Data repeat notice after applying the edit and summary', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20');
  await editCell(studio, 'Year', 2, '2023-01-01');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByText('1 category repeats.', { exact: true })).toBeVisible();
  await expect
    .element(notice.getByText('Sum them, average them, or show a table.', { exact: true }))
    .toBeVisible();
  await notice.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(notice).not.toBeInTheDocument();
  const after = await downloadProject(studio);
  expect(
    after.spec.data.map(({ Year, Value }: { Year: string; Value: number }) => ({ Year, Value })),
  ).toEqual([{ Year: '2023-01-01', Value: 30 }]);
});

test('Undo after a successful tab fix does not restore its old refusal', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  const before = await downloadProject(studio);
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect
    .element(
      alert.getByText('6 categories repeat. Sum them, average them, or show a table.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await alert.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(alert).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(alert).not.toBeInTheDocument();
});

test('correcting a refused Data edit removes obsolete fixes, including after Undo', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20');
  const before = await downloadProject(studio);
  await editCell(studio, 'Year', 2, '2023-01-01');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('button', { name: 'Show a table', exact: true }))
    .toBeVisible();
  await editCell(studio, 'Year', 2, '2025-01-01');
  const corrected = await downloadProject(studio);
  expect(corrected.source).toEqual([before.source[0], { ...before.source[1], Year: '2025-01-01' }]);
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(notice.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(notice.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
});

test('Show a table clears the refused tab pick when the chart is already a table', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    JSON.stringify(
      tableSpec([
        { Region: 'North', Value: 10 },
        { Region: 'North', Value: 20 },
      ]),
    ),
  );
  await goToTab(studio, 'Chart type');
  const before = await downloadProject(studio);
  expect(before.chartType).toBe('table');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect.element(alert.getByText(repeats, { exact: true })).toBeVisible();
  await alert.getByRole('button', { name: 'Show a table', exact: true }).click();
  await expect.element(alert).not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a refused Data suggestion stays on the source until Sum opens the recovered chart', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio
    .getByRole('textbox', { name: 'Your data' })
    .fill('Region,Product,Sales\nNorth,A,10\nNorth,B,20\nSouth,A,40');
  await studio.getByRole('button', { name: 'Create chart' }).click();
  const choices = studio.getByRole('grid', { name: 'Suggested for your data' });
  await expect
    .element(choices.getByRole('row', { name: 'Table' }))
    .toHaveAttribute('aria-selected', 'true');
  const original = await downloadProject(studio);
  await choices.getByRole('row', { name: 'Bar', exact: true }).click();
  const alert = studio.getByRole('region', { name: 'Data', exact: true }).getByRole('alert');
  await expect.element(alert.getByText(repeats, { exact: true })).toBeVisible();
  expect(await downloadProject(studio)).toEqual(original);
  await alert.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', selected: true }))
    .toBeVisible();
  const chart = await downloadProject(studio);
  expect(chart.source).toEqual(original.source);
  expect(chart.chartType).toBe('bar');
  expect(
    chart.spec.data.map(({ Region, Sales }: { Region: string; Sales: number }) => [Region, Sales]),
  ).toEqual([
    ['North', 30],
    ['South', 40],
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Sum repeated categories');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(original);
});

test('a saved numeric year table offers a line without adding a summary', async () => {
  const project = tableProject(
    importedFromResult({
      columns: ['year', 'series', 'life'],
      rows: [
        [2019, 'Japan', 84],
        [2020, 'Japan', 85],
        [2019, 'Brazil', 75],
        [2020, 'Brazil', 76],
      ],
    }),
  );
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project });
  const before = await downloadProject(studio);
  await studio
    .getByRole('grid', { name: 'Lines and areas', exact: true })
    .getByRole('row', { name: 'Line', exact: true })
    .click();
  const alert = studio.getByRole('tabpanel').getByRole('alert');
  await expect.element(alert).toBeVisible();
  expect(
    alert
      .getByRole('button')
      .elements()
      .map((b) => b.textContent),
  ).toEqual(['Read year as a date', 'Sum', 'Average', 'Show a table']);
  await alert.getByRole('button', { name: 'Read year as a date' }).click();
  const after = await downloadProject(studio);
  expect(after.chartType).toBe('line');
  expect(after.recipe).toEqual([]);
  expect(
    after.spec.data.map((row: { year: string; series: string; life: number }) => [
      row.year,
      row.series,
      row.life,
    ]),
  ).toEqual([
    ['2019', 'Japan', 84],
    ['2020', 'Japan', 85],
    ['2019', 'Brazil', 75],
    ['2020', 'Brazil', 76],
  ]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Read year as a date and choose Line');
  await undo.click();
  expect(await downloadProject(studio)).toEqual(before);
});
