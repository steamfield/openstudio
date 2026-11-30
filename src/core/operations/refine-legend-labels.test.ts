/** Legend setters preserve authored columns and encoding settings. */
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { updateSpec } from '../project';
import { legendPositionOf, legendShownOf } from '../refine/legend-label-controls';
import { chartOf } from '../spec-kind';
import { operations } from './registry';

it.each([
  [true, 'Label only highlighted columns'],
  [false, 'Label every column'],
] as const)('names highlighted-only column labels with on=%s', (on, label) => {
  const project = refineProject('column');
  const operation = operations['labels.setHighlightedOnly'];
  expect(operation.label(operation.parse({ on }), project, project)).toBe(label);
});

const project = refineProject('line');
const chart = chartOf(project.spec);
if (!chart) throw new Error('Expected chart');
it.each([
  [{}, '“format”, “prefix” or “suffix” is required.'],
  [null, '“input” must be an object.'],
  [42, '“input” must be an object.'],
])('rejects label formatting without fields in %j', (input, message) => {
  expect(run(refineProject('bar'), 'labels.setFormat', input)).toEqual({
    ok: false,
    reason: 'input',
    message,
  });
});

describe('legend position', () => {
  it.each([
    ['top', 'Move the legend to the top'],
    ['top-left', 'Move the legend to the top left'],
    ['bottom-right', 'Move the legend to the bottom right'],
    ['right', 'Move the legend to the right'],
    ['bottom', 'Move the legend to the bottom'],
    ['inline', 'Move the legend inline'],
    ['auto', 'Place the legend automatically'],
  ] as const)('sets %s', (position, label) => {
    const start = updateSpec(project, { ...chart, legend: { columns: 2, position: 'right' } });
    expectEdit(
      start,
      { name: 'legend.setPosition', input: { position } },
      updateSpec(start, {
        ...chart,
        legend: { columns: 2, ...(position === 'auto' ? {} : { position }) },
      }),
      label,
    );
  });
  it('rejects middle', () =>
    expectBadInput(project, 'legend.setPosition', { position: 'middle' }, 'position'));
});
describe('legend visibility', () => {
  it.each([
    ['off', false, 'Hide the legend'],
    ['on', true, 'Show the legend'],
    ['auto', undefined, 'Show the legend automatically'],
  ] as const)('sets %s and removes the legacy encoding legend', (choice, show, label) => {
    const spec = structuredClone(chart);
    const color = spec.encoding.color;
    if (!color || !('field' in color)) throw new Error('Expected color field');
    color.legend = null;
    spec.legend = { columns: 2, show: false };
    const start = updateSpec(project, spec);
    expectEdit(
      start,
      { name: 'legend.setShown', input: { choice } },
      updateSpec(start, {
        ...chart,
        legend: { columns: 2, ...(show === undefined ? {} : { show }) },
      }),
      label,
    );
  });
  it('guards charts without a legend declaration', () =>
    expect(run(refineProject('bar'), 'legend.setShown', { choice: 'off' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Legend visibility does not apply to a bar chart.',
    }));
  it('reads default, explicit and legacy legend settings', () => {
    expect(legendPositionOf({ ...chart, legend: undefined })).toBe('auto');
    expect(legendPositionOf({ ...chart, legend: { position: 'top-left' } })).toBe('top-left');
    expect(legendShownOf({ ...chart, legend: { show: false } })).toBe('off');
    expect(legendShownOf({ ...chart, legend: { show: true } })).toBe('on');
    expect(legendShownOf({ ...chart, legend: undefined })).toBe('auto');
    const legacy = structuredClone(chart);
    const color = legacy.encoding.color;
    if (!color || !('field' in color)) throw new Error('Expected color field');
    color.legend = null;
    expect(legendShownOf(legacy)).toBe('off');
  });
});
