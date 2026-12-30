/** Compiled ordering for stacked category charts. */
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType } from '../chart-type';
import { recordOperation, undoHistory } from '../history';
import { REFINE_CONTROLS } from '../refine/controls';
import { chartOf } from '../spec-kind';
import { operations } from './registry';

test.each([
  ['stacked-bar', 'grouped', 'x', null, 'Group the bars', 'grouped-bar'],
  ['grouped-column', 'stacked', 'y', 'zero', 'Stack the columns', 'stacked-column'],
  ['stacked-bar', 'percent', 'x', 'normalize', 'Show bars as share of total', 'stacked-bar'],
  ['stacked-area', 'grouped', 'y', null, 'Overlap the areas', 'area'],
  ['stacked-area', 'stacked', 'y', 'zero', 'Stack the areas', 'stacked-area'],
  ['stacked-area', 'percent', 'y', 'normalize', 'Show areas as share of total', 'stacked-area'],
] as const)(
  '%s stack %s preserves authored settings and names the edit',
  (type, choice, axis, stack, label, derived) => {
    const project = refineProject(type);
    const call = { name: 'mark.setStack', input: { choice } } as const;
    expectRefineEdit(
      project,
      call,
      (chart) => {
        const channel = chart.encoding[axis];
        if (!channel) throw new Error('Missing value axis');
        channel.stack = stack;
      },
      label,
    );
    const result = run(project, call.name, call.input);
    expect(result.ok && deriveChartType(result.project.spec)).toBe(derived);
  },
);

test('percent stacking replaces an authored currency format', () => {
  const project = authored('stacked-bar', (chart) => {
    if (chart.encoding.x) chart.encoding.x.axis = { format: '$,.0f' };
  });
  const percent = run(project, 'mark.setStack', { choice: 'percent' });
  if (!percent.ok) throw Error(percent.message);
  expect(percent.label).toBe('Show bars as share of total');
  const channel = chartOf(percent.project.spec)?.encoding.x;
  expect([channel?.stack, channel?.axis]).toEqual(['normalize', {}]);
  expect(run(percent.project, 'mark.setStack', { choice: 'stacked' })).toEqual({
    ok: true,
    project,
    label: 'Stack the bars',
  });
});

test('leaving Percent restores currency and Undo restores the whole currency document', () => {
  const project = authored('stacked-bar', (chart) => {
    if (chart.encoding.x) chart.encoding.x.axis = { title: 'Revenue', format: '$,.0f' };
  });
  const percent = run(project, 'mark.setStack', { choice: 'percent' });
  if (!percent.ok) throw new Error(percent.message);
  const history = recordOperation(
    { past: [], present: project, future: [] },
    percent.project,
    percent.label,
  );
  for (const choice of ['stacked', 'grouped']) {
    const next = run(percent.project, 'mark.setStack', { choice });
    if (!next.ok) throw new Error(next.message);
    expect(chartOf(next.project.spec)?.encoding.x?.axis).toEqual({
      title: 'Revenue',
      format: '$,.0f',
    });
    const stacked = recordOperation(history, next.project, next.label);
    expect(undoHistory(stacked).present).toEqual(percent.project);
    expect(undoHistory(undoHistory(stacked)).present).toEqual(project);
  }
});

test('absolute stacking retains an authored percent format outside Percent mode', () => {
  const project = authored('grouped-column', (chart) => {
    if (chart.encoding.y) chart.encoding.y.axis = { format: '.0%' };
  });
  expectRefineEdit(
    project,
    { name: 'mark.setStack', input: { choice: 'stacked' } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.stack = 'zero';
    },
    'Stack the columns',
  );
});

test.each([
  ['bar', 'y', 'paddingInner', 'Set bar spacing to 20%'],
  ['column', 'x', 'paddingInner', 'Set column spacing to 20%'],
] as const)('sets %s spacing on its category axis', (type, axis, key, label) => {
  expectRefineEdit(
    refineProject(type),
    { name: 'bars.setSpacing', input: { percent: 20 } },
    (chart) => {
      const channel = chart.encoding[axis];
      if (channel) channel.scale = { ...channel.scale, [key]: 0.2 };
    },
    label,
  );
});

test('temporal columns use scale padding for spacing', () => {
  const project = authored('column', (chart) => {
    if (chart.encoding.x) chart.encoding.x.type = 'temporal';
    chart.data = chart.data.map((row, index) => ({ ...row, company: `202${index}-01-01` }));
  });
  expectRefineEdit(
    project,
    { name: 'bars.setSpacing', input: { percent: 20 } },
    (chart) => {
      if (chart.encoding.x) chart.encoding.x.scale = { ...chart.encoding.x.scale, padding: 0.2 };
    },
    'Set column spacing to 20%',
  );
});

test.each([false, true])(
  'line width preserves a mark without a series, object mark %s',
  (objectMark) => {
    const project = authored('line', (chart) => {
      delete chart.encoding.color;
      chart.mark = objectMark ? { type: 'line', opacity: 0.7 } : 'line';
    });
    expectRefineEdit(
      project,
      { name: 'lines.setWidth', input: { width: 3 } },
      (chart) => {
        chart.mark = { type: 'line', ...(objectMark ? { opacity: 0.7 } : {}), strokeWidth: 3 };
      },
      'Set line width to 3',
    );
  },
);

test.each([
  [{ lineStyle: 'dashed' }, 'Dash the Acme line'],
  [{ lineStyle: 'dotted' }, 'Dot the Acme line'],
  [{ lineStyle: 'solid' }, 'Make the Acme line solid'],
  [{ strokeWidth: 3 }, 'Set the Acme line width to 3'],
  [{ lineStyle: 'dashed', strokeWidth: 3 }, 'Change the Acme line style'],
] as const)('edits one line style with %j', (style, label) => {
  expectRefineEdit(
    refineProject('line'),
    { name: 'lines.setSeriesStyle', input: { ref: 'series:Acme', ...style } },
    (chart) => {
      chart.seriesStyles = { ...chart.seriesStyles, Acme: style };
    },
    label,
  );
});

test.each([
  [
    'line',
    'mark.setStack',
    { choice: 'grouped' },
    'refused',
    'Stack mode does not apply to a line chart.',
  ],
  [
    'line',
    'bars.setSpacing',
    { percent: 20 },
    'refused',
    'Bar spacing does not apply to a line chart.',
  ],
  ['bar', 'bars.setSpacing', { percent: 95 }, 'input', 'Use spacing from 0% to 90%.'],
  ['line', 'lines.setWidth', { width: 9 }, 'input', 'Use a width from 0.5 to 8.'],
  [
    'line',
    'lines.setSeriesStyle',
    { ref: 'series:Zeta', lineStyle: 'dashed' },
    'refused',
    'There is no Zeta series in this chart.',
  ],
  [
    'line',
    'lines.setSeriesStyle',
    { ref: 'series:Acme' },
    'input',
    '“lineStyle” or “strokeWidth” is required.',
  ],
] as const)('refuses %s %s with %j', (type, name, input, reason, message) => {
  expect(run(refineProject(type), name, input)).toEqual({ ok: false, reason, message });
});

test('stacking an area without a series asks for Group by', () => {
  const project = authored('area', (chart) => {
    delete chart.encoding.color;
  });
  expect(run(project, 'mark.setStack', { choice: 'grouped' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Choose a Group by column in Chart type first.',
  });
});

test('value sorting orders stacked bars by the total across all series', () => {
  const project = authored('stacked-bar', (chart) => {
    if (chart.encoding.y) chart.encoding.y.type = 'nominal';
    chart.data = [
      { year: 'North', company: 'Acme', revenue: 40 },
      { year: 'North', company: 'Beta', revenue: 1 },
      { year: 'South', company: 'Acme', revenue: 25 },
      { year: 'South', company: 'Beta', revenue: 35 },
      { year: 'West', company: 'Acme', revenue: 5 },
      { year: 'West', company: 'Beta', revenue: 5 },
    ].map((row, index) => ({ ...row, _rowId: `row-${index}` }));
  });
  const sorted = run(project, 'sorting.setOrder', { axis: 'y', by: 'value', descending: true });
  if (!sorted.ok) throw new Error(sorted.message);
  const chart = chartOf(sorted.project.spec);
  if (!chart) throw new Error('Expected a stacked bar chart.');
  expect(chart.encoding.y?.sort).toBe('-x');
  const layout = compileChart(chart, { width: 800, height: 600 });
  expect(layout.axes.y?.ticks.map((tick) => tick.value)).toEqual(['South', 'North', 'West']);
});

test.each([false, null] as const)('percent stacking preserves a hidden value axis (%s)', (axis) => {
  const project = authored('stacked-bar', (chart) => {
    if (chart.encoding.x) chart.encoding.x.axis = axis;
  });
  expectRefineEdit(
    project,
    { name: 'mark.setStack', input: { choice: 'percent' } },
    (chart) => {
      if (chart.encoding.x) chart.encoding.x.stack = 'normalize';
    },
    'Show bars as share of total',
  );
});

test('temporal spacing reads the padding it renders when paddingInner is also authored', () => {
  const project = authored('column', (chart) => {
    if (chart.encoding.x) {
      chart.encoding.x.type = 'temporal';
      chart.encoding.x.scale = { padding: 0.4, paddingInner: 0.1 };
    }
    chart.data = chart.data.map((row, index) => ({ ...row, company: `202${index}-01-01` }));
  });
  const call = { name: 'bars.setSpacing', input: { percent: 30 } } as const;
  expectRefineEdit(
    project,
    call,
    (chart) => {
      if (chart.encoding.x) chart.encoding.x.scale = { padding: 0.3, paddingInner: 0.1 };
    },
    'Set column spacing to 30%',
  );
  const edited = run(project, call.name, call.input);
  if (!edited.ok) throw new Error(edited.message);
  const chart = chartOf(edited.project.spec);
  if (!chart) throw new Error('Expected a column chart.');
  const parsed = operations[call.name].parse(call.input);
  expect(REFINE_CONTROLS[call.name].read(chart, parsed)).toEqual(parsed);
});

test('sorting refuses an authored category domain instead of claiming the order changed', () => {
  const project = authored('bar', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { domain: ['Acme', 'Beta', 'Core'] };
  });
  expect(run(project, 'sorting.setOrder', { axis: 'y', by: 'value', descending: true })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'This axis lists its categories in a fixed order, so sorting cannot change it.',
  });
});

test('Percent suspends area units on the value axis and line ends until Stacked', () => {
  const project = authored('stacked-area', (chart) => {
    chart.encoding.y!.axis = { labelPrefix: '$', labelSuffix: 'm', format: ',.1f' };
    chart.encoding.y!.format = '$,.1f';
    chart.endpointLabels = { show: true, prefix: 'US$', suffix: 'm', format: ',.1f' };
  });
  const percent = run(project, 'mark.setStack', { choice: 'percent' });
  if (!percent.ok) throw Error(percent.message);
  expect(percent.label).toBe('Show areas as share of total');
  const chart = chartOf(percent.project.spec)!;
  expect([chart.encoding.y?.axis, chart.encoding.y?.format, chart.endpointLabels]).toEqual([
    {},
    undefined,
    { show: true },
  ]);
  expect(run(percent.project, 'mark.setStack', { choice: 'stacked' })).toEqual({
    ok: true,
    label: 'Stack the areas',
    project,
  });
});

test('Percent does not let an assistant reintroduce currency on shares', () => {
  const project = refineProject('stacked-bar');
  const result = run(project, 'mark.setStack', { choice: 'percent' });
  if (!result.ok) throw Error(result.message);
  expect(result.label).toBe('Show bars as share of total');
  const refusal = {
    ok: false,
    reason: 'refused',
    message: 'Switch out of Percent to add a prefix or suffix.',
  };
  expect(run(result.project, 'axis.setAffixes', { axis: 'x', prefix: '$', suffix: '' })).toEqual(
    refusal,
  );
  expect(run(result.project, 'labels.setFormat', { prefix: '$' })).toEqual(refusal);
  const area = run(refineProject('stacked-area'), 'mark.setStack', { choice: 'percent' });
  if (!area.ok) throw Error(area.message);
  expect(area.label).toBe('Show areas as share of total');
  expect(run(area.project, 'labels.setEndpointAffixes', { prefix: '$', suffix: '' })).toEqual(
    refusal,
  );
});
