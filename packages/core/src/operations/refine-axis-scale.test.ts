/** Axis scale edits preserve authored settings and refuse invalid input precisely. */
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { expectBadInput, run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType, markOf } from '../chart-type';
import { chartOf } from '../spec-kind';

test.each([
  [0, 700, { domainMin: 0, domainMax: 700 }, 'Set the vertical axis range to 0 to 700'],
  [0, null, { domainMin: 0 }, 'Start the vertical axis at 0'],
  [null, 700, { domainMax: 700 }, 'End the vertical axis at 700'],
] as const)('sets range %s to %s while keeping scale settings', (min, max, ends, label) => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.scale = { zero: false };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setRange', input: { axis: 'y', min, max } },
    (chart) => {
      chart.encoding.y!.scale = { zero: false, ...ends };
    },
    label,
  );
});
test('automatic range removes an empty scale', () => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.scale = { domainMin: 0, domainMax: 700 };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setRange', input: { axis: 'y', min: null, max: null } },
    (chart) => {
      delete chart.encoding.y!.scale;
    },
    'Use an automatic range',
  );
});
test('range replaces a numeric domain and still compiles', () => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.scale = { domain: [0, 500] };
  });
  const call = { name: 'axis.setRange', input: { axis: 'y', min: 0, max: 700 } } as const;
  expectRefineEdit(
    project,
    call,
    (chart) => {
      chart.encoding.y!.scale = { domainMin: 0, domainMax: 700 };
    },
    'Set the vertical axis range to 0 to 700',
  );
  const changed = run(project, call.name, call.input);
  if (!changed.ok) throw new Error(changed.message);
  const chart = chartOf(changed.project.spec);
  if (!chart) throw new Error('Expected chart.');
  expect(() => compileChart(chart, { width: 680, height: 500 })).not.toThrow();
});
test.each([500, 600])('minimum %s must be below maximum 500', (min) => {
  const project = refineProject('line');
  const input = { axis: 'y', min, max: 500 };
  expectBadInput(project, 'axis.setRange', input);
  expect(run(project, 'axis.setRange', input)).toEqual({
    ok: false,
    reason: 'input',
    message: 'The minimum has to be below the maximum, 500.',
  });
});
test('range minimum must be a number or null', () => {
  const project = refineProject('line');
  const input = { axis: 'y', min: '0', max: null };
  expectBadInput(project, 'axis.setRange', input, '“min”');
});
test.each([
  ['bar', 'y', 'Axis ranges apply to number axes.'],
  ['line', 'x', 'Axis ranges apply to number axes.'],
  ['pie', 'y', 'Axis range does not apply to a pie chart.'],
] as const)('refuses range on %s %s', (type, axis, message) => {
  expect(run(refineProject(type), 'axis.setRange', { axis, min: 0, max: 700 })).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});
test('tick count keeps the axis angle', () => {
  expectRefineEdit(
    refineProject('line'),
    { name: 'axis.setTickCount', input: { axis: 'y', count: 5 } },
    (chart) => {
      chart.encoding.y!.axis = { labelAngle: -45, tickCount: 5 };
    },
    'Show about 5 ticks on the vertical axis',
  );
});
test('automatic ticks remove only the authored count', () => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.axis = { labelAngle: -45, tickCount: 5 };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setTickCount', input: { axis: 'y', count: null } },
    (chart) => {
      chart.encoding.y!.axis = { labelAngle: -45 };
    },
    'Use automatic ticks on the vertical axis',
  );
});
test.each([1, 2.5])('tick count %s needs a whole number of at least two', (count) => {
  const project = refineProject('line');
  const input = { axis: 'y', count };
  expectBadInput(project, 'axis.setTickCount', input, 'Use 2 ticks or more.');
  expect(run(project, 'axis.setTickCount', input)).toEqual({
    ok: false,
    reason: 'input',
    message: 'Use 2 ticks or more.',
  });
});
test.each([
  ['axis.setTickCount', { count: 5 }],
  ['axis.setGrid', { choice: 'on' }],
  ['axis.setAffixes', { prefix: '$', suffix: 'bn' }],
] as const)('%s refuses a hidden axis', (name, input) => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.axis = false;
  });
  expect(run(project, name, { axis: 'y', ...input })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Show the vertical axis first.',
  });
});
test.each([
  ['on', true, 'Show gridlines on the vertical axis'],
  ['off', false, 'Hide gridlines on the vertical axis'],
  ['auto', undefined, 'Use automatic gridlines on the vertical axis'],
] as const)('grid %s keeps the axis angle', (choice, grid, label) => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.axis = { labelAngle: -45, grid: true };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setGrid', input: { axis: 'y', choice } },
    (chart) => {
      chart.encoding.y!.axis = { labelAngle: -45, ...(grid !== undefined && { grid }) };
    },
    label,
  );
});
test.each([
  ['', 'bn', 'Set the vertical axis suffix to “bn”'],
  ['$', '', 'Set the vertical axis prefix to “$”'],
  ['$', 'bn', 'Set the vertical axis prefix to “$” and suffix to “bn”'],
  ['', '', 'Clear the vertical axis prefix and suffix'],
] as const)('sets affixes %s / %s without losing the axis angle', (prefix, suffix, label) => {
  const project = authored('line', (chart) => {
    chart.encoding.y!.axis = { labelAngle: -45, labelPrefix: '£', labelSuffix: 'm' };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setAffixes', input: { axis: 'y', prefix, suffix } },
    (chart) => {
      if (prefix || suffix)
        chart.endpointLabels = { ...(prefix && { prefix }), ...(suffix && { suffix }) };
      chart.encoding.y!.axis = {
        labelAngle: -45,
        ...(prefix && { labelPrefix: prefix }),
        ...(suffix && { labelSuffix: suffix }),
      };
    },
    label,
  );
});
test.each(['point', 'dot'] as const)(
  'swapping %s moves the entire channels and keeps its type',
  (type) => {
    const project = refineProject(type);
    const before = chartOf(project.spec);
    if (!before) throw new Error('Expected chart.');
    const mark = markOf(before);
    expectRefineEdit(
      project,
      { name: 'axis.swap', input: {} },
      (chart) => {
        [chart.encoding.x, chart.encoding.y] = [chart.encoding.y, chart.encoding.x];
      },
      'Swap the axes',
    );
    const changed = run(project, 'axis.swap', {});
    if (!changed.ok) throw new Error(changed.message);
    expect(deriveChartType(changed.project.spec)).toBe(type);
    const chart = chartOf(changed.project.spec);
    if (!chart) throw new Error('Expected chart.');
    expect(markOf(chart)).toBe(mark);
  },
);
test('bars do not offer swapping axes', () => {
  expect(run(refineProject('bar'), 'axis.swap', {})).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Swapping axes does not apply to a bar chart.',
  });
});
