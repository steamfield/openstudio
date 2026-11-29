import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { fieldChannel } from '../core/composition';
import type { OperationName } from '../core/operations/types';
import { newProject, updateSpec } from '../core/project';
import { changeSeriesColor, seriesColors } from '../core/series-style';
import {
  checkedEncoding,
  withAreaComparison,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../steps/visualize/refine/chart-options';
import { expectBadInput, expectEdit, run } from '../test/fixtures/operation-assertions';
import { rates } from '../test/fixtures/phase-3-projects';

const line = {
  ...rates,
  endpointLabels: { format: '.1%' },
  labels: { format: '.2f' },
} satisfies ChartSpec;
const { x, y } = line.encoding;
const area: ChartSpec = { ...line, mark: 'area' };
const categoryChart: ChartSpec = {
  ...line,
  encoding: { ...line.encoding, x: { ...x, type: 'ordinal' } },
};
const range: ChartSpec = {
  mark: 'range',
  data: [line.data[0], line.data[1]],
  encoding: {
    x: { field: 'Rate', type: 'quantitative' },
    x2: { field: 'Revenue', type: 'quantitative' },
    y: { field: 'Region', type: 'nominal' },
  },
};
function axisSpec(chart: ChartSpec, axis: 'x' | 'y', channel: EncodingChannel) {
  return checkedEncoding(chart, { ...chart.encoding, [axis]: channel });
}

interface RefineCase {
  name: OperationName;
  label: string;
  input: Record<string, unknown>;
  invalid: [field: string, value: unknown];
  start?: ChartSpec;
  expected: () => ChartSpec;
}

const cases: RefineCase[] = [
  {
    name: 'axis.setField',
    label: 'Set the vertical axis field to Revenue',
    input: { axis: 'y', field: 'Revenue' },
    invalid: ['field', 7],
    expected: () => axisSpec(line, 'y', fieldChannel(line, 'Revenue', y)),
  },
  {
    name: 'axis.setTitle',
    label: 'Set the vertical axis title to “Growth rate”',
    input: { axis: 'y', title: 'Growth rate' },
    invalid: ['title', 7],
    expected: () => axisSpec(line, 'y', { ...y, axis: { title: 'Growth rate' } }),
  },
  {
    name: 'axis.setShown',
    label: 'Show the horizontal axis',
    input: { axis: 'x', shown: true },
    invalid: ['shown', 'true'],
    expected: () => axisSpec(line, 'x', { ...x, axis: {} }),
  },
  {
    name: 'axis.setFormat',
    label: 'Set the vertical axis format to “0.0%”',
    input: { axis: 'y', format: '0.0%' },
    invalid: ['format', 7],
    expected: () =>
      axisSpec(line, 'y', { ...y, format: '0.0%', axis: { title: 'Rate', format: '0.0%' } }),
  },
  {
    name: 'axis.setZeroBaseline',
    label: 'Include zero on the vertical axis',
    input: { axis: 'y', choice: 'true' },
    invalid: ['choice', 'sometimes'],
    expected: () => axisSpec(line, 'y', withZeroBaseline(y, 'true')),
  },
  {
    name: 'axis.setIntervalEndpoint',
    label: 'Set the horizontal axis interval endpoint to Revenue',
    start: {
      ...range,
      encoding: { ...range.encoding, x2: { field: 'Rate', type: 'quantitative' } },
    },
    input: { axis: 'x', field: 'Revenue' },
    invalid: ['axis', 'z'],
    expected: () => range,
  },
  {
    name: 'labels.setEndpointLabels',
    label: 'Hide endpoint labels',
    input: { choice: 'off' },
    invalid: ['choice', 'maybe'],
    expected: () => withEndpointLabels(line, 'off'),
  },
  {
    name: 'labels.setDataLabels',
    label: 'Show all data labels',
    input: { choice: 'all' },
    invalid: ['choice', 7],
    expected: () => withDataLabels(line, 'all'),
  },
  {
    name: 'colors.setField',
    label: 'Color by Region',
    input: { field: 'Region' },
    invalid: ['field', 7],
    expected: () =>
      checkedEncoding(line, {
        ...line.encoding,
        color: { field: 'Region', type: 'nominal' },
      }),
  },
  {
    name: 'colors.setSeriesColor',
    label: 'Set the Acme series color to #c0392b',
    input: { ref: 'series:Acme', color: '#c0392b' },
    invalid: ['ref', 7],
    expected: () => changeSeriesColor(line, seriesColors(line), 'Acme', '#c0392b'),
  },
  {
    name: 'mark.setSmallMultiples',
    label: 'Split into small multiples by Region',
    input: { field: 'Region' },
    invalid: ['field', 7],
    expected: () =>
      checkedEncoding(line, {
        ...line.encoding,
        facet: { field: 'Region', type: 'nominal' },
      }),
  },
  {
    name: 'mark.setAreaComparison',
    label: 'Compare areas by share of total',
    start: area,
    input: { choice: 'normalize' },
    invalid: ['choice', 'pie'],
    expected: () => checkedEncoding(area, withAreaComparison(area, 'normalize')),
  },
  {
    name: 'sorting.setCategoryOrder',
    label: 'Sort the horizontal axis in ascending order',
    start: categoryChart,
    input: { axis: 'x', choice: 'ascending' },
    invalid: ['choice', 'custom'],
    expected: () =>
      axisSpec(categoryChart, 'x', withCategoryOrder(categoryChart.encoding.x!, 'ascending')),
  },
];

describe('chart Refine operations', () => {
  it.each(cases)('$label and preserves the rest of the design', ({
    name,
    input,
    start = line,
    expected,
    label,
  }) => {
    const project = newProject(start);
    expectEdit(project, { name, input }, updateSpec(project, expected()), label);
  });

  it.each(cases)('$name refuses malformed input', ({
    name,
    input,
    start = line,
    invalid: [field, value],
  }) => {
    expectBadInput(newProject(start), name, { ...input, [field]: value }, field);
  });

  it('refuses a color for a series that no longer exists', () => {
    const project = newProject({
      ...line,
      encoding: { ...line.encoding, color: { field: 'Region', type: 'nominal' } },
    });
    expect(
      run(project, 'colors.setSeriesColor', { ref: 'series:Acme', color: '#c0392b' }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'There is no Acme series in this chart.',
    });
  });

  it('refuses an axis field that would overlap observations', () => {
    const project = newProject({
      ...line,
      data: line.data.map((row) => ({ ...row, Region: 'North' })),
    });
    expect(run(project, 'axis.setField', { axis: 'x', field: 'Region' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.',
    });
  });
});
