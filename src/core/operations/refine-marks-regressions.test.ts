/** Compiled ordering for stacked category charts. */
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { REFINE_CONTROLS } from '../refine/controls';
import { chartOf } from '../spec-kind';
import { operations } from './registry';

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
