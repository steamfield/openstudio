/** Stack, spacing and line operation contracts. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType } from '../chart-type';
import { recordOperation, undoHistory } from '../history';
import { chartOf } from '../spec-kind';

test.each([
  ['stacked-bar', 'grouped', 'x', null, 'Group the bars', 'grouped-bar'],
  ['grouped-column', 'stacked', 'y', 'zero', 'Stack the columns', 'stacked-column'],
  ['stacked-bar', 'percent', 'x', 'normalize', 'Show bars as share of total', 'stacked-bar'],
  ['stacked-area', 'grouped', 'y', null, 'Overlap the areas', 'area'],
  ['stacked-area', 'stacked', 'y', 'zero', 'Stack the areas', 'stacked-area'],
  ['stacked-area', 'percent', 'y', 'normalize', 'Show areas as share of total', 'stacked-area'],
] as const)('%s stack %s preserves authored settings and names the edit', (type, choice, axis, stack, label, derived) => {
  const project = refineProject(type);
  const call = { name: 'mark.setStack', input: { choice } } as const;
  expectRefineEdit(
    project,
    call,
    (chart) => {
      const channel = chart.encoding[axis];
      if (!channel) throw new Error('Missing value axis');
      channel.stack = stack;
      if (choice === 'percent')
        channel.axis = { ...(typeof channel.axis === 'object' ? channel.axis : {}), format: '.0%' };
    },
    label,
  );
  const result = run(project, call.name, call.input);
  expect(result.ok && deriveChartType(result.project.spec)).toBe(derived);
});
test('percent stacking replaces an authored currency format', () => {
  const project = authored('stacked-bar', (chart) => {
    if (chart.encoding.x) chart.encoding.x.axis = { format: '$,.0f' };
  });
  expectRefineEdit(
    project,
    { name: 'mark.setStack', input: { choice: 'percent' } },
    (chart) => {
      if (chart.encoding.x) {
        chart.encoding.x.stack = 'normalize';
        chart.encoding.x.axis = { format: '.0%' };
      }
    },
    'Show bars as share of total',
  );
});
test('leaving Percent removes its format and Undo restores the whole currency document', () => {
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
    expect(chartOf(next.project.spec)?.encoding.x?.axis).toEqual({ title: 'Revenue' });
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
test.each([
  false,
  true,
])('line width preserves a mark without a series, object mark %s', (objectMark) => {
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
});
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
  ['bar', 'bars.setSpacing', { percent: 95 }, 'input', '“percent” must be between 0 and 90.'],
  ['line', 'lines.setWidth', { width: 9 }, 'input', '“width” must be between 0.5 and 8.'],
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
