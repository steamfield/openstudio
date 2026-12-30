import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { applyOk, expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { newChartFromText } from '../new-chart';
import { newProject, updateSpec } from '../project';
import type { OperationName } from './types';

const line = {
  ...rates,
  endpointLabels: { format: '.1%' },
  labels: { format: '.2f' },
} satisfies ChartSpec;
/** The second palette color a chart colored by Company assigns, written out from the design tokens. */
const BETA_DEFAULT = '#9b6d1d';
const bar: ChartSpec = {
  ...line,
  mark: 'bar',
  encoding: {
    x: { field: 'Rate', type: 'quantitative' },
    y: { field: 'Company', type: 'nominal' },
  },
};
// Keep the imported channels and metadata that this test reads.
const range: ChartSpec = {
  mark: 'range',
  data: [line.data[0], line.data[1]],
  encoding: {
    x: { field: 'Rate', type: 'quantitative' },
    x2: { field: 'Revenue', type: 'quantitative' },
    y: { field: 'Region', type: 'nominal' },
  },
};

interface RefineCase {
  name: OperationName;
  label: string;
  input: Record<string, unknown>;
  invalid: [field: string, value: unknown];
  start?: ChartSpec;
  expected: ChartSpec;
  picked?: { field: string; names: string[] };
}

/** Each expected spec is written out from the input and the fixture, never built by the operation's own helpers. */
const cases: RefineCase[] = [
  {
    name: 'axis.setField',
    label: 'Set the vertical axis field to Revenue',
    input: { axis: 'y', field: 'Revenue' },
    invalid: ['field', 7],
    expected: {
      ...line,
      encoding: { ...line.encoding, y: { field: 'Revenue', type: 'quantitative' } },
    },
  },
  {
    name: 'axis.setTitle',
    label: 'Set the vertical axis title to “Growth rate”',
    input: { axis: 'y', title: 'Growth rate' },
    invalid: ['title', 7],
    expected: {
      ...line,
      encoding: {
        ...line.encoding,
        y: { field: 'Rate', type: 'quantitative', axis: { title: 'Growth rate' } },
      },
    },
  },
  {
    name: 'axis.setShown',
    label: 'Show the horizontal axis',
    input: { axis: 'x', shown: true },
    invalid: ['shown', 'true'],
    expected: {
      ...line,
      encoding: { ...line.encoding, x: { field: 'Year', type: 'temporal', axis: {} } },
    },
  },
  {
    name: 'axis.setFormat',
    label: 'Set the vertical axis format to “0.0%”',
    input: { axis: 'y', format: '0.0%' },
    invalid: ['format', 7],
    expected: {
      ...line,
      encoding: {
        ...line.encoding,
        y: {
          field: 'Rate',
          type: 'quantitative',
          format: '0.0%',
          axis: { title: 'Rate', format: '0.0%' },
        },
      },
    },
  },
  {
    name: 'axis.setZeroBaseline',
    label: 'Include zero on the vertical axis',
    input: { axis: 'y', choice: 'true' },
    invalid: ['choice', 'sometimes'],
    expected: {
      ...line,
      encoding: {
        ...line.encoding,
        y: {
          field: 'Rate',
          type: 'quantitative',
          axis: { title: 'Rate' },
          scale: { zero: true },
        },
      },
    },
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
    expected: range,
  },
  {
    name: 'labels.setEndpointLabels',
    label: 'Hide endpoint labels',
    input: { choice: 'off' },
    invalid: ['choice', 'maybe'],
    expected: { ...line, endpointLabels: { format: '.1%', show: false } },
  },
  {
    name: 'labels.setDataLabels',
    label: 'Show all data labels',
    start: bar,
    input: { choice: 'all' },
    invalid: ['choice', 7],
    expected: {
      ...line,
      mark: 'bar',
      encoding: {
        x: { field: 'Rate', type: 'quantitative' },
        y: { field: 'Company', type: 'nominal' },
      },
      labels: { format: '.2f', density: 'all' },
    },
  },
  {
    name: 'colors.setField',
    label: 'Color by Region',
    input: { field: 'Region' },
    invalid: ['field', 7],
    expected: {
      ...line,
      encoding: { ...line.encoding, color: { field: 'Region', type: 'nominal' } },
    },
  },
  {
    name: 'colors.setSeriesColor',
    label: 'Set the Acme series color to #c0392b',
    picked: { field: 'Company', names: ['Acme'] },
    input: { ref: 'series:Acme', color: '#c0392b' },
    invalid: ['ref', 7],
    expected: {
      ...line,
      encoding: {
        ...line.encoding,
        color: {
          field: 'Company',
          type: 'nominal',
          scale: { domain: ['Acme', 'Beta'], range: ['#c0392b', BETA_DEFAULT] },
        },
      },
    },
  },
  {
    name: 'mark.setSmallMultiples',
    label: 'Split into small multiples by Region',
    input: { field: 'Region' },
    invalid: ['field', 7],
    expected: {
      ...line,
      encoding: { ...line.encoding, facet: { field: 'Region', type: 'nominal' } },
    },
  },
];

describe('chart Refine operations', () => {
  it.each(cases)(
    '$label and preserves the rest of the design',
    ({ name, input, start = line, expected, label, picked }) => {
      const project = newProject(start);
      const next = updateSpec(project, expected);
      if (picked) next.refineSettings = { picked };
      expectEdit(project, { name, input }, next, label);
    },
  );

  it.each(cases)(
    '$name refuses malformed input',
    ({ name, input, start = line, invalid: [field, value] }) => {
      expectBadInput(newProject(start), name, { ...input, [field]: value }, field);
    },
  );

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
        '1 category repeats. Choose fields that tell them apart, or set a Summary on the Data step.',
    });
  });
});

describe('axis format validation', () => {
  it.each([
    ['y', '.1%%', '“.1%%” is not a number format, such as ,.1f.'],
    ['y', 'abc', '“abc” is not a number format, such as ,.1f.'],
    ['x', 'abc', '“abc” is not a date format, such as %b %Y.'],
  ] as const)('rejects %s format %s with an input error', (axis, format, message) => {
    const project = refineProject('line');
    expectBadInput(project, 'axis.setFormat', { axis, format });
    expect(run(project, 'axis.setFormat', { axis, format })).toEqual({
      ok: false,
      reason: 'input',
      message,
    });
  });
  it.each([
    ['line', 'x', '%Y', 'Set the horizontal axis format to “%Y”'],
    ['line', 'y', 'percent', 'Set the vertical axis format to “percent”'],
    ['bar', 'y', 'abc', 'Set the vertical axis format to “abc”'],
  ] as const)('accepts %s %s format %s', (type, axis, format, label) => {
    expectRefineEdit(
      refineProject(type),
      { name: 'axis.setFormat', input: { axis, format } },
      (chart) => {
        const channel = chart.encoding[axis]!;
        channel.format = format;
        channel.axis = { ...(typeof channel.axis === 'object' ? channel.axis : {}), format };
      },
      label,
    );
  });
  it('clearing a format keeps the other axis settings', () => {
    const project = authored('line', (chart) => {
      chart.encoding.y!.format = ',.1f';
      chart.encoding.y!.axis = { labelAngle: -45, format: ',.1f' };
    });
    expectRefineEdit(
      project,
      { name: 'axis.setFormat', input: { axis: 'y', format: '' } },
      (chart) => {
        delete chart.encoding.y!.format;
        chart.encoding.y!.axis = { labelAngle: -45 };
      },
      'Use automatic formatting on the vertical axis',
    );
  });
});

it('changing the axis field reads the unit of the new measure', () => {
  const start = newChartFromText('Branch,Visits,Rate\nNorth,10,92%\nSouth,12,95%');
  const bar = applyOk(start, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['Branch'], values: ['Visits'] },
  });
  expect(bar.label).toBe('Change chart type to Bar');
  const changed = applyOk(bar.project, 'axis.setField', { axis: 'x', field: 'Rate' });
  expect(changed.label).toBe('Set the horizontal axis field to Rate');
  if ('type' in changed.project.spec) throw new Error('Expected a chart');
  expect(changed.project.spec.encoding).toEqual({
    x: { field: 'Rate', type: 'quantitative', format: '.1f%' },
    y: { field: 'Branch', type: 'nominal' },
    key: { field: '_rowId', type: 'nominal' },
  });
});

it('the new interval endpoint keeps its currency on the same axis as the start', () => {
  const table = newChartFromText('Branch,Low,High,Target\nNorth,$10,$12,$13\nSouth,$8,$11,$14');
  const range = applyOk(table, 'chartType.choose', {
    type: 'range',
    assignment: { labels: ['Branch'], values: ['Low'], end: ['High'] },
  });
  expect(range.label).toBe('Change chart type to Range plot');
  const changed = applyOk(range.project, 'axis.setIntervalEndpoint', {
    axis: 'x',
    field: 'Target',
  });
  expect(changed.label).toBe('Set the horizontal axis interval endpoint to Target');
  if ('type' in changed.project.spec) throw new Error('Expected a chart');
  expect(changed.project.spec.encoding).toEqual({
    x: { field: 'Low', type: 'quantitative', format: 'currency' },
    x2: { field: 'Target', type: 'quantitative', format: 'currency' },
    y: { field: 'Branch', type: 'nominal' },
    key: { field: '_rowId', type: 'nominal' },
  });
});
