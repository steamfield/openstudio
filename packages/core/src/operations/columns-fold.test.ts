/** Rename and source identity boundaries found while reviewing calculated Values. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { profileColumns, readAssignment } from '../chart-types/assign';
import { encodingRows } from '../composition';
import { newProject, type StudioProject } from '../project';
import { chartOf } from '../spec-kind';
import { columnInputSpec } from './columns';

const authored: NonNullable<ChartSpec['transform']> = [
  { calculate: { op: '*', field: 'Sales', value: 0.2 }, as: 'Margin' },
  { calculate: { op: '*', field: 'Sales', value: 2 }, as: 'Series' },
  { calculate: { op: '*', field: 'Sales', value: 3 }, as: 'Value' },
];

const fold = { fold: ['Sales', 'Margin'], as: ['Series 2', 'Value 2'] };

function calculatedChart(repeats = false): StudioProject {
  // The gallery would replace the authored transform or encoding under test.
  return newProject({
    mark: 'line',
    data: [
      { Region: 'West', Sales: 10, Profit: 2, Company: 'A' },
      { Region: repeats ? 'West' : 'East', Sales: 20, Profit: 3, Company: 'B' },
    ],
    transform: authored,
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Sales', type: 'quantitative' },
    },
  });
}

function succeeded(edit: ReturnType<typeof run>) {
  if (!edit.ok) throw new Error(edit.message);
  return edit;
}

function values(project = calculatedChart(), columns = ['Sales', 'Margin']) {
  return succeeded(run(project, 'columns.set', { role: 'values', columns })).project;
}

function expectFold(project: StudioProject, columns = fold.fold) {
  expect(chartOf(project.spec)?.transform).toEqual([...authored, { ...fold, fold: columns }]);
  expect(project.recipe).toEqual([]);
  expect(readAssignment(project.spec, project.recipe)).toEqual({
    labels: ['Region'],
    values: columns,
  });
}

function calculatedChartRenamed(): StudioProject {
  // The gallery would replace the authored transform or encoding under test.
  return newProject({
    mark: 'line',
    data: dataTable([
      { Region: 'West', Sales: 10, Profit: 2 },
      { Region: 'East', Sales: 20, Profit: 3 },
    ]).rows,
    transform: [
      { calculate: { op: '*', field: 'Sales', value: 0.2 }, as: 'Margin' },
      { calculate: { op: '*', field: 'Sales', value: 2 }, as: 'Series' },
      { calculate: { op: '*', field: 'Sales', value: 3 }, as: 'Value' },
    ],
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Sales', type: 'quantitative' },
    },
  });
}

function valuesRenamed(project = calculatedChartRenamed(), columns = ['Sales', 'Margin']) {
  return succeeded(run(project, 'columns.set', { role: 'values', columns })).project;
}

describe('calculated Values', () => {
  it('appends one fold after authored outputs with available headings and the Values label', () => {
    const edit = succeeded(
      run(calculatedChart(), 'columns.set', {
        role: 'values',
        columns: ['Sales', 'Margin'],
      }),
    );
    expect(edit.label).toBe('Show Sales and Margin as values');
    expectFold(edit.project);
    expect(chartOf(edit.project.spec)?.encoding).toEqual({
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Value 2', type: 'quantitative' },
      color: { field: 'Series 2', type: 'nominal' },
    });
    expect(
      encodingRows(edit.project.spec).map((row) => [row.Region, row['Series 2'], row['Value 2']]),
    ).toEqual([
      ['West', 'Sales', 10],
      ['West', 'Margin', 2],
      ['East', 'Sales', 20],
      ['East', 'Margin', 4],
    ]);
  });

  it('reads a matching final fold as several Values without Group by', () => {
    const chart = chartOf(calculatedChart().spec)!;
    const imported: ChartSpec = {
      ...chart,
      mark: 'line',
      transform: [...authored, { fold: ['Sales', 'Margin'], as: ['Series 2', 'Value 2'] }],
      encoding: {
        x: { field: 'Region', type: 'ordinal' },
        y: { field: 'Value 2', type: 'quantitative' },
        color: { field: 'Series 2', type: 'nominal' },
      },
    };
    expect(readAssignment(imported)).toEqual({ labels: ['Region'], values: ['Sales', 'Margin'] });
  });

  it.each(['not last', 'different key', 'different value'])(
    'reads an author fold plainly when %s',
    (kind) => {
      const chart = chartOf(calculatedChart().spec)!;
      const after: NonNullable<ChartSpec['transform']> =
        kind === 'not last'
          ? [{ calculate: { op: '*', field: 'Profit', value: 2 }, as: 'After' }]
          : [];
      const imported: ChartSpec = {
        ...chart,
        mark: 'line',
        transform: [
          ...(authored ?? []),
          { fold: ['Sales', 'Margin'], as: ['Series 2', 'Value 2'] },
          ...after,
        ],
        encoding: {
          x: { field: 'Region', type: 'ordinal' },
          y: { field: kind === 'different value' ? 'Profit' : 'Value 2', type: 'quantitative' },
          color: { field: kind === 'different key' ? 'Region' : 'Series 2', type: 'nominal' },
        },
      };
      expect(readAssignment(imported)).toEqual({
        labels: ['Region'],
        values: [kind === 'different value' ? 'Profit' : 'Value 2'],
        ...(kind === 'different key' ? {} : { groupBy: ['Series 2'] }),
      });
    },
  );

  it('replaces the fold in place, preserving headings and chosen order', () => {
    expectFold(values(values(), ['Margin', 'Profit', 'Sales']), ['Margin', 'Profit', 'Sales']);
  });

  it('removes the fold and Group by for one calculated Value', () => {
    const single = values(values(), ['Margin']);
    expect(chartOf(single.spec)?.transform).toEqual(authored);
    expect(single.recipe).toEqual([]);
    expect(readAssignment(single.spec, single.recipe)).toEqual({
      labels: ['Region'],
      values: ['Margin'],
    });
    expect(chartOf(single.spec)?.encoding).toEqual({
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Margin', type: 'quantitative' },
    });
  });

  it('switches between fold and recipe stack with exactly one representation', () => {
    const chart = chartOf(calculatedChart().spec)!;
    const wide = newProject({
      ...chart,
      data: chart.data.map((row, i) => ({ ...row, Cost: i + 1 })),
    });
    const dependent = values(values(wide), ['Sales', 'Profit']);
    expectFold(dependent, ['Sales', 'Profit']);
    expect(
      encodingRows(dependent.spec).map((row) => [row['Series 2'], row['Value 2'], row.Margin]),
    ).toEqual([
      ['Sales', 10, 2],
      ['Profit', 2, 2],
      ['Sales', 20, 4],
      ['Profit', 3, 4],
    ]);
    const source = values(dependent, ['Profit', 'Cost']);
    expect(chartOf(source.spec)?.transform).toEqual(authored);
    expect(source.recipe).toEqual([
      {
        id: 'phase-3-id',
        kind: 'stack',
        owner: 'columns',
        columns: ['Profit', 'Cost'],
        key: 'Series 2',
        value: 'Value 2',
      },
    ]);
    expectFold(values(source));
  });

  it('profiles pre-fold columns for pickers, suggestions and the gallery', () => {
    const input = columnInputSpec(values());
    expect(chartOf(input)?.transform).toEqual(authored);
    expect(profileColumns(input).columns.map(({ field }) => field)).toEqual([
      'Region',
      'Sales',
      'Profit',
      'Company',
      'Margin',
      'Series',
      'Value',
    ]);
  });

  it('carries several Values to a stacking type and the first Value to a nonstacking type', () => {
    const stacked = succeeded(
      run(values(), 'chartType.choose', { type: 'stacked-column' }),
    ).project;
    expectFold(stacked);
    expect(stacked.chartType).toBe('stacked-column');
    const result = succeeded(run(stacked, 'chartType.choose', { type: 'bar' }));
    expect(result.label).toBe('Change chart type to Bar');
    expect(result.notice).toBe('Removes Margin from Values.');
    const single = result.project;
    expect(chartOf(single.spec)?.transform).toEqual(authored);
    expect(single.recipe).toEqual([]);
    expect(readAssignment(single.spec, single.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales'],
    });
  });

  it('facets small multiples on the fold key and combines them again', () => {
    const split = succeeded(run(values(), 'columns.setSmallMultiples', { on: true })).project;
    expectFold(split);
    expect(chartOf(split.spec)?.encoding.facet).toEqual({ field: 'Series 2', type: 'nominal' });
    const combined = succeeded(run(split, 'columns.setSmallMultiples', { on: false })).project;
    expectFold(combined);
    expect(chartOf(combined.spec)?.encoding.facet).toBeUndefined();
  });

  it.each(['pie', 'donut'])('builds %s as small multiples on the fold key', (type) => {
    const pie = succeeded(run(values(), 'chartType.choose', { type })).project;
    expectFold(pie);
    expect(chartOf(pie.spec)?.encoding).toEqual({
      color: { field: 'Region', type: 'ordinal' },
      theta: { field: 'Value 2', type: 'quantitative' },
      facet: { field: 'Series 2', type: 'nominal' },
    });
  });

  it('refuses Group by with several calculated Values', () => {
    expect(run(values(), 'columns.set', { role: 'groupBy', columns: ['Company'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Use several Values or a Group by column, not both.',
    });
  });

  it('still refuses a Value absent from source and authored outputs', () => {
    expect(
      run(calculatedChart(), 'columns.set', { role: 'values', columns: ['Sales', 'Missing'] }),
    ).toEqual({ ok: false, reason: 'refused', message: 'Missing is not in the data.' });
  });

  it('refuses an unavailable Value in a chart type assignment before folding', () => {
    expect(
      run(calculatedChart(), 'chartType.choose', {
        type: 'area',
        assignment: { labels: ['Region'], values: ['Margin', 'Missing'] },
      }),
    ).toEqual({ ok: false, reason: 'refused', message: 'Missing is not in the data.' });
  });

  it('refuses folded observations that repeat a category and series', () => {
    expect(
      run(calculatedChart(true), 'columns.set', { role: 'values', columns: ['Sales', 'Margin'] }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: '1 category repeats. Sum them, average them, or show a table.',
    });
  });

  it('keeps the fold and redraws calculated Values after a source cell edit', () => {
    const edited = succeeded(
      run(values(), 'data.setCells', { start: { row: 0, column: 'Sales' }, cells: [['30']] }),
    ).project;
    expectFold(edited);
    expect(
      encodingRows(edited.spec).map((row) => [row.Region, row['Series 2'], row['Value 2']]),
    ).toEqual([
      ['West', 'Sales', 30],
      ['West', 'Margin', 6],
      ['East', 'Sales', 20],
      ['East', 'Margin', 4],
    ]);
  });
});

it('renames source Values in a Columns fold and its preceding calculations', () => {
  const renamed = succeeded(
    run(valuesRenamed(), 'data.renameColumn', { column: 'Sales', name: 'Revenue' }),
  ).project;
  expect(readAssignment(renamed.spec, renamed.recipe)).toEqual({
    labels: ['Region'],
    values: ['Revenue', 'Margin'],
  });
  expect(chartOf(renamed.spec)?.transform).toEqual([
    { calculate: { op: '*', field: 'Revenue', value: 0.2 }, as: 'Margin' },
    { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Series' },
    { calculate: { op: '*', field: 'Revenue', value: 3 }, as: 'Value' },
    { fold: ['Revenue', 'Margin'], as: ['Series 2', 'Value 2'] },
  ]);
  expect(encodingRows(renamed.spec).map((row) => [row['Series 2'], row['Value 2']])).toEqual([
    ['Revenue', 10],
    ['Margin', 2],
    ['Revenue', 20],
    ['Margin', 4],
  ]);
});

it('keeps source identity through folding, Data edits, small multiples and one Value', () => {
  const chart = chartOf(calculatedChartRenamed().spec)!;
  // Keep the imported channels and metadata that this test reads.
  const keyed = newProject({
    ...chart,
    mark: 'line',
    data: chart.data.map((row, index) => ({ ...row, ID: index })),
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Sales', type: 'quantitative' },
      key: { field: 'ID', type: 'nominal' },
    },
  });
  const folded = valuesRenamed(keyed);
  expect(folded.sourceKey).toBe('ID');
  expect(chartOf(folded.spec)?.encoding.key).toBeUndefined();
  const edited = succeeded(
    run(folded, 'data.setCells', { start: { row: 0, column: 'Sales' }, cells: [['30']] }),
  ).project;
  expect(edited.sourceKey).toBe('ID');
  expect(chartOf(edited.spec)?.encoding.key).toBeUndefined();
  const split = succeeded(run(edited, 'columns.setSmallMultiples', { on: true })).project;
  expect(split.sourceKey).toBe('ID');
  const single = valuesRenamed(split, ['Margin']);
  expect(single.sourceKey).toBe('ID');
  expect(chartOf(single.spec)?.encoding.key).toEqual({ field: 'ID', type: 'nominal' });
  expect(single.source).toEqual(edited.source);
});

it('renames authored fold inputs without renaming their output headings', () => {
  const chart = chartOf(calculatedChartRenamed().spec)!;
  const imported = newProject({
    ...chart,
    mark: 'line',
    transform: [
      { fold: ['Sales', 'Profit'], as: ['Sales', 'Value'] },
      { aggregate: [{ field: 'Value', op: 'sum', as: 'Total' }], groupby: ['Region'] },
    ],
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Total', type: 'quantitative' },
    },
  });
  const renamed = succeeded(
    run(imported, 'data.renameColumn', { column: 'Sales', name: 'Revenue' }),
  ).project;
  expect(chartOf(renamed.spec)?.transform).toEqual([
    { fold: ['Revenue', 'Profit'], as: ['Sales', 'Value'] },
    { aggregate: [{ field: 'Value', op: 'sum', as: 'Total' }], groupby: ['Region'] },
  ]);
  expect(encodingRows(renamed.spec)).toEqual([
    { Region: 'West', Total: 12 },
    { Region: 'East', Total: 23 },
  ]);
});
