/** Label examples reflect plotted values and the chart's normalization. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { computeFieldFormatContext } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { refineProject } from '../../test/fixtures/refine-projects';
import { chartOf } from '../spec-kind';
import { formatExample, labelValues } from './label-example';

function sample(type: 'bar' | 'donut' | 'point'): ChartSpec {
  const chart = chartOf(refineProject(type).spec);
  if (!chart) throw new Error('Expected chart.');
  return chart;
}

test('plain bars collect every value and format the example with affixes', () => {
  const values = labelValues(sample('bar'));
  expect(values).toEqual([20, 30, 40]);
  expect(formatExample(values[0], '.1f', computeFieldFormatContext(values), '$', 'm')).toBe(
    '$20.0m',
  );
});

test('an invalid or absent format falls back to the default formatter', () => {
  const context = computeFieldFormatContext([20, 30, 40]);
  expect(formatExample(20, 'lots', context, '', ' units')).toBe('20 units');
  expect(formatExample(20, undefined, context, '', ' units')).toBe('20 units');
});

test('two numeric axes keep the horizontal values used by the existing label example', () => {
  expect(labelValues(sample('point'))).toEqual([20, 30, 40]);
});

test.each([
  'column',
  'row',
  'facet',
] as const)('percent bars normalize each category and %s group', (facet) => {
  const chart: ChartSpec = {
    ...sample('bar'),
    mark: 'bar',
    encoding: {
      x: { field: 'value', type: 'quantitative', stack: 'normalize' },
      y: { field: 'category', type: 'nominal' },
      color: { field: 'series', type: 'nominal' },
      [facet]: { field: 'panel', type: 'nominal' },
    },
    data: [
      { category: 'A', panel: 'North', series: 'One', value: 20 },
      { category: 'A', panel: 'North', series: 'Two', value: 30 },
      { category: 'A', panel: 'South', series: 'One', value: 30 },
      { category: 'A', panel: 'South', series: 'Two', value: 70 },
      { category: 'B', panel: 'North', series: 'One', value: 10 },
      { category: 'B', panel: 'North', series: 'Two', value: 30 },
    ],
  };
  expect(labelValues(chart)).toEqual([0.4, 0.6, 0.3, 0.7, 0.25, 0.75]);
});

test('donuts use shares by default and raw values for an authored number format', () => {
  const chart = sample('donut');
  expect(labelValues(chart)).toEqual([20 / 90, 30 / 90, 40 / 90]);
  expect(labelValues({ ...chart, labels: { format: '.1f' } })).toEqual([20, 30, 40]);
});
