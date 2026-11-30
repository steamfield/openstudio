/** Refused repeat fixes report on the surface where the author pressed them. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { newProject } from '../core/project';
import { downloadProject, goToTab, importData } from '../test/data-step';
import { editCell } from '../test/grid';
import { renderStudio } from '../test/studio';

const refusal = 'Choose distinct, available grouping fields and a separate summary field.';
const repeats = '1 category repeats. Sum them, average them, or show a table.';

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

test('a refused tab fix replaces the tab alert without a global notice or partial edit', async () => {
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
  await alert.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(alert).toHaveTextContent(refusal);
  await expect.element(alert.getByRole('button')).not.toBeInTheDocument();
  await expect.element(studio.getByRole('alert')).toHaveLength(1);
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a refused saved-chart fix stays on the banner and leaves the other fixes available', async () => {
  const studio = await renderStudio({ project: newProject(calculatedChart('bar')) });
  const before = await downloadProject(studio);
  const canvas = studio.getByRole('main', { name: 'Canvas', exact: true });
  await expect.element(canvas.getByText(repeats, { exact: true })).toBeVisible();
  await canvas.getByRole('button', { name: 'Average', exact: true }).click();
  await expect.element(canvas.getByRole('alert').getByText(refusal, { exact: true })).toBeVisible();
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
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(canvas.getByText(repeats, { exact: true })).toBeVisible();
});

test('a refused Data fix replaces the notice and keeps the source edit unapplied', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: newProject(calculatedChart('bar', false)),
  });
  const before = await downloadProject(studio);
  await editCell(studio, 'Region', 2, 'North');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByText(repeats, { exact: true })).toBeVisible();
  await notice.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(notice.getByText(refusal, { exact: true })).toBeVisible();
  for (const name of ['Sum', 'Average', 'Show a table'])
    await expect.element(notice.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Sum clears a Data repeat notice after applying the edit and summary', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20');
  await editCell(studio, 'Year', 2, '2023-01-01');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(notice.getByText(repeats, { exact: true })).toBeVisible();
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
    JSON.stringify({
      type: 'table',
      columns: [{ key: 'Region' }, { key: 'Value' }],
      data: [
        { Region: 'North', Value: 10 },
        { Region: 'North', Value: 20 },
      ],
    }),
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
