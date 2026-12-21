/** Category lists preserve the engine's domain for authored sorts and incomplete data. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { refineProject } from '../../test/fixtures/refine-projects';
import { dataTable } from '../../test/generate/tables-custom';
import { withSortOrder } from '../operations/refine-chart-spec';
import { chartOf, isSupported } from '../spec-kind';
import { categoryOrderOf } from './category-order';

const dataOrder = [
  'India',
  'China',
  'United States',
  'Indonesia',
  'Pakistan',
  'Nigeria',
  'Brazil',
  'Bangladesh',
  'Russia',
  'Ethiopia',
];

const nameOrder = [
  'Bangladesh',
  'Brazil',
  'China',
  'Ethiopia',
  'India',
  'Indonesia',
  'Nigeria',
  'Pakistan',
  'Russia',
  'United States',
];

const sorts: [NonNullable<ChartSpec['encoding']['y']>['sort'], string[]][] = [
  [null, dataOrder],
  ['ascending', nameOrder],
  ['descending', [...nameOrder].reverse()],
  ['-x', dataOrder],
  ['x', [...dataOrder].reverse()],
  [
    ['China', 'India'],
    ['China', 'India', ...dataOrder.slice(2)],
  ],
];

function comparison(): ChartSpec {
  const pattern = referencePatterns.find(({ id }) => id === 'ranking');
  if (!pattern || !isSupported(pattern.spec)) throw new Error('Expected comparison sample.');
  const chart = chartOf(pattern.spec);
  if (!chart) throw new Error('Expected comparison sample.');
  return structuredClone(chart);
}

function bars(): ChartSpec {
  // Inference needs the original channels before the gallery assigns fields.
  return {
    mark: 'bar',
    data: dataTable([
      { category: 'A', value: 4 },
      { category: 'B', value: 10 },
      { category: 'C', value: 2 },
    ]).rows,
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

test.each(sorts)('reads category domain for sort %j', (sort, expected) => {
  const chart = comparison();
  chart.encoding.y!.sort = sort;
  expect(categoryOrderOf(chart, 'y')).toEqual(expected);
});

test.each(sorts)('matches compiled tick order for sort %j', (sort) => {
  const chart = comparison();
  chart.encoding.y!.sort = sort;
  const ticks = compileChart(chart, { width: 680, height: 600 }).axes.y?.ticks.map(
    ({ label }) => label,
  );
  expect(ticks).toHaveLength(10);
  expect(categoryOrderOf(chart, 'y')).toEqual(ticks);
});

test('an authored domain supplies exactly its categories', () => {
  const chart = comparison();
  chart.encoding.y!.scale = { domain: ['China', 'India', 'Brazil'] };
  expect(categoryOrderOf(chart, 'y')).toEqual(['China', 'India', 'Brazil']);
});

test('value sorting sums stacked series per category', () => {
  const project = refineProject(
    'stacked-bar',
    'year,company,revenue,region\nSouth,Acme,10,South\nSouth,Beta,30,South\nNorth,Acme,25,North\nNorth,Beta,5,North\nWest,Acme,12,West\nWest,Beta,2,West',
  );
  const chart = chartOf(project.spec);
  if (!chart?.encoding.y) throw new Error('Expected category axis.');
  chart.encoding.y.field = 'region';
  chart.encoding.y.sort = '-x';
  expect(categoryOrderOf(chart, 'y')).toEqual(['South', 'North', 'West']);
});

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

test('value sorting uses the calculated values on the plotted rows', () => {
  const chart = bars();
  chart.transform = [{ calculate: { op: '*', field: 'value', value: 2 }, as: 'calculated' }];
  chart.encoding.x = { field: 'calculated', type: 'quantitative' };
  chart.encoding.y = { field: 'category', type: 'nominal', sort: '-x' };
  expectDomain(chart, ['B', 'A', 'C']);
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

test('manual sorting excludes categories removed by a filter', () => {
  const chart = bars();
  chart.transform = [{ filter: { field: 'value', gt: 3 } }];
  chart.encoding.y!.sort = ['C', 'B'];
  expectDomain(chart, ['B', 'A']);
});

test('distinct sorting ranks categories by their different plotted values', () => {
  const chart = bars();
  chart.data.push({ category: 'B', value: 5 });
  chart.encoding.y!.sort = { field: 'value', order: 'descending', op: 'distinct' };
  expectDomain(chart, ['B', 'A', 'C']);
});
