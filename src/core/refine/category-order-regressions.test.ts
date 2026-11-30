/** Category lists preserve the engine's domain for authored sorts and incomplete data. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { withSortOrder } from '../operations/refine-chart-spec';
import { categoryOrderOf } from './category-order';

function bars(): ChartSpec {
  return {
    mark: 'bar',
    data: [
      { category: 'A', value: 4 },
      { category: 'B', value: 10 },
      { category: 'C', value: 2 },
    ],
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'category', type: 'nominal' },
    },
  };
}

function expectDomain(chart: ChartSpec, expected: string[]) {
  expect(categoryOrderOf(chart, 'y')).toEqual(expected);
  expect(
    compileChart(chart, { width: 680, height: 600 }).axes.y?.ticks.map(({ label }) => label),
  ).toEqual(expected);
}

test('missing categories are omitted from the list and manual-order validation', () => {
  const chart = bars();
  chart.data = [
    { category: 'A', value: 4 },
    { category: null, value: 8 },
    { value: 3 },
    { category: 'B', value: 10 },
  ];
  expect.soft(categoryOrderOf(chart, 'y')).toEqual(['A', 'B']);
  const ordered = withSortOrder(chart, {
    axis: 'y',
    by: 'manual',
    descending: false,
    order: ['B', 'A'],
  });
  expect(ordered).toEqual({
    ...chart,
    encoding: { ...chart.encoding, y: { ...chart.encoding.y, sort: ['B', 'A'] } },
  });
  expectDomain(ordered, ['B', 'A']);
});

test('value-sort sugar resolves before calculated values are available', () => {
  const chart = bars();
  chart.transform = [{ calculate: { op: '*', field: 'value', value: 2 }, as: 'calculated' }];
  chart.encoding.x = { field: 'calculated', type: 'quantitative' };
  chart.encoding.y = { field: 'category', type: 'nominal', sort: '-x' };
  expectDomain(chart, ['A', 'B', 'C']);
});

test('field-based sorts use the engine aggregate and default sum', () => {
  const chart = bars();
  chart.data = [
    { category: 'A', value: 4 },
    { category: 'A', value: 4 },
    { category: 'B', value: 10 },
  ];
  const sorts = [
    { sort: { field: 'value', order: 'descending' }, order: ['B', 'A'] },
    { sort: { field: 'value', order: 'descending', op: 'mean' }, order: ['B', 'A'] },
    { sort: { field: 'value', order: 'descending', op: 'count' }, order: ['A', 'B'] },
    { sort: { field: 'value', order: 'descending', op: 'distinct' }, order: ['A', 'B'] },
  ] as const;
  for (const { sort, order } of sorts) {
    chart.encoding.y = { field: 'category', type: 'nominal', sort };
    expectDomain(chart, [...order]);
  }
});

test('repeated authored sort entries keep only their first occurrence', () => {
  const chart = bars();
  chart.encoding.y = { field: 'category', type: 'nominal', sort: ['B', 'B', 'A'] };
  expectDomain(chart, ['B', 'A', 'C']);
});

test('data order still reads categories after filtering the plotted rows', () => {
  const chart = bars();
  chart.transform = [{ filter: { field: 'value', gt: 3 } }];
  expectDomain(chart, ['A', 'B']);
});
