/** Label examples reflect plotted values and the chart's normalization. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { computeFieldFormatContext } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { refineProject } from '../../test/fixtures/refine-projects';
import { dataTable } from '../../test/generate/tables-custom';
import { chartOf } from '../spec-kind';
import { chartFormatContext, formatExample, labelValues } from './label-example';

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

test.each([
  ['one decimal is enough for every value', [18.2, 26.4], ['18.2', '26.4']],
  ['a whole number takes the decimals of its neighbors', [40, 12.25], ['40.00', '12.25']],
  ['whole numbers alone stay whole', [40, 12], ['40', '12']],
  ['large values stay compact beside decimals', [1351, 18.2], ['1.4k', '18.2']],
])('automatic decimals: %s', (_name, values, shown) => {
  const context = chartFormatContext(values);
  expect(values.map((value) => formatExample(value, undefined, context))).toEqual(shown);
});

test('two numeric axes keep the horizontal values used by the existing label example', () => {
  expect(labelValues(sample('point'))).toEqual([20, 30, 40]);
});

test.each(['bar', 'donut'])(
  '%s examples skip blank and non-finite cells from the first row onward',
  (type) => {
    const data = [null, '', '12', Number.NaN, Number.POSITIVE_INFINITY, 20, null, 30].map(
      (value, index) => ({ value, category: String(index) }),
    );
    const chart: ChartSpec =
      type === 'donut'
        ? /* Inference needs the original channels before the gallery assigns fields. */ {
            mark: 'arc',
            encoding: {
              theta: { field: 'value', type: 'quantitative' },
              color: { field: 'category', type: 'nominal' },
            },
            data,
          }
        : /* Inference needs the original channels before the gallery assigns fields. */ {
            mark: 'bar',
            encoding: {
              x: { field: 'value', type: 'quantitative' },
              y: { field: 'category', type: 'nominal' },
            },
            data,
          };
    expect(labelValues(chart)).toEqual(type === 'donut' ? [0.4, 0.6] : [20, 30]);
  },
);

test('percent stacks keep each finite value aligned with its category after gaps', () => {
  // Inference needs the original channels before the gallery assigns fields.
  const chart: ChartSpec = {
    ...sample('bar'),
    mark: 'bar',
    encoding: {
      x: { field: 'value', type: 'quantitative', stack: 'normalize' },
      y: { field: 'category', type: 'nominal' },
    },
    data: [
      { category: 'A', value: 20 },
      { category: 'B', value: null },
      { category: 'B', value: 30 },
      { category: 'A', value: Number.POSITIVE_INFINITY },
      { category: 'A', value: 30 },
      { category: 'B', value: 70 },
    ],
  };
  expect(labelValues(chart)).toEqual([0.4, 0.3, 0.6, 0.7]);
});

test.each(['column', 'row', 'facet'] as const)(
  'percent bars normalize each category and %s group',
  (facet) => {
    // Inference needs the original channels before the gallery assigns fields.
    const chart: ChartSpec = {
      ...sample('bar'),
      mark: 'bar',
      encoding: {
        x: { field: 'value', type: 'quantitative', stack: 'normalize' },
        y: { field: 'category', type: 'nominal' },
        color: { field: 'series', type: 'nominal' },
        [facet]: { field: 'panel', type: 'nominal' },
      },
      data: dataTable([
        { category: 'A', panel: 'North', series: 'One', value: 20 },
        { category: 'A', panel: 'North', series: 'Two', value: 30 },
        { category: 'A', panel: 'South', series: 'One', value: 30 },
        { category: 'A', panel: 'South', series: 'Two', value: 70 },
        { category: 'B', panel: 'North', series: 'One', value: 10 },
        { category: 'B', panel: 'North', series: 'Two', value: 30 },
      ]).rows,
    };
    expect(labelValues(chart)).toEqual([0.4, 0.6, 0.3, 0.7, 0.25, 0.75]);
  },
);

test('donuts use shares by default and raw values for an authored number format', () => {
  const chart = sample('donut');
  expect(labelValues(chart)).toEqual([20 / 90, 30 / 90, 40 / 90]);
  expect(labelValues({ ...chart, labels: { format: '.1f' } })).toEqual([20, 30, 40]);
});
