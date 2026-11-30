/** Category order agrees with OpenChart's tick domain, independent of drawn bar positions. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { refineProject } from '../../test/fixtures/refine-projects';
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
