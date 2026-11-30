/** Edge cases for numeric scales and preserving authored highlight palettes. */
import type { ScaleConfig } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { deriveChartType } from '../chart-type';
import { AXIS_SCALE_CONTROLS } from '../refine/axis-scale-controls';
import { COLOR_CONTROLS } from '../refine/color-controls';
import { seriesColors } from '../series-style';
import { chartOf } from '../spec-kind';

test.each([
  NaN,
  Infinity,
  -Infinity,
  null,
])('log refuses a value that is not finite and above zero: %s', (value) => {
  const project = authored('line', (chart) => {
    chart.data[0].revenue = value;
  });
  expect(run(project, 'axis.setScaleType', { axis: 'y', type: 'log' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Log scale needs values above zero. 1 value is zero or below.',
  });
});

test('log checks plotted values after transforms', () => {
  const project = authored('line', (chart) => {
    chart.data[0].revenue = 0;
    chart.transform = [{ filter: { field: 'revenue', gt: 0 } }];
  });
  expectRefineEdit(
    project,
    { name: 'axis.setScaleType', input: { axis: 'y', type: 'log' } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.scale = { type: 'log' };
    },
    'Use a log scale on the vertical axis',
  );
});

test('linear keeps unrelated scale settings and accepts non-positive observations', () => {
  const project = authored('line', (chart) => {
    chart.data[0].revenue = 0;
    if (chart.encoding.y) chart.encoding.y.scale = { type: 'log', domainMin: 1, nice: false };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setScaleType', input: { axis: 'y', type: 'linear' } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.scale = { domainMin: 1, nice: false };
    },
    'Use a linear scale on the vertical axis',
  );
});

test('scale and tick controls read authored settings and bound both tick edits', () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) {
      chart.encoding.y.scale = { type: 'log' };
      chart.encoding.y.axis = { tickStep: 0.5 };
    }
  });
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected chart');
  expect(AXIS_SCALE_CONTROLS['axis.setScaleType'].read(chart, { axis: 'y' })).toEqual({
    axis: 'y',
    type: 'log',
  });
  expect(AXIS_SCALE_CONTROLS['axis.setTickStep'].read(chart, { axis: 'y' })).toEqual({
    axis: 'y',
    step: 0.5,
  });
  expect(AXIS_SCALE_CONTROLS['axis.setScaleType'].touches(chart, { axis: 'y' })).toEqual([
    '/encoding/y/scale/type',
  ]);
  for (const name of ['axis.setTickStep', 'axis.setTickCount']) {
    expect(AXIS_SCALE_CONTROLS[name].touches(chart, { axis: 'y' })).toEqual([
      '/encoding/y/axis/tickCount',
      '/encoding/y/axis/tickStep',
    ]);
  }
});

test('highlight color preserves authored colors for every unhighlighted category', () => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = {
      field: 'company',
      type: 'nominal',
      legend: null,
      highlight: ['Acme', 'Beta'],
      scale: {
        domain: ['Core', 'Beta', 'Acme'],
        range: ['#123456', '#654321', '#abcdef'],
        scheme: 'green',
      },
    };
  });
  expectRefineEdit(
    project,
    { name: 'colors.setHighlightColor', input: { color: '#d9622b' } },
    (chart) => {
      const color = chart.encoding.color;
      if (!color || !('field' in color)) throw new Error('Expected color field');
      color.scale = { ...color.scale, range: ['#123456', '#d9622b', '#d9622b'] };
    },
    'Set the highlight color to #d9622b',
  );
  const changed = run(project, 'colors.setHighlightColor', { color: '#d9622b' });
  if (!changed.ok) throw new Error(changed.message);
  const chart = chartOf(changed.project.spec);
  if (!chart) throw new Error('Expected chart');
  expect(COLOR_CONTROLS['colors.setHighlightColor'].read(chart, {})).toEqual({ color: '#d9622b' });
  const unhighlighted = run(changed.project, 'colors.setHighlight', { values: [] });
  if (!unhighlighted.ok) throw new Error(unhighlighted.message);
  const unmuted = chartOf(unhighlighted.project.spec);
  if (!unmuted) throw new Error('Expected chart');
  expect(Object.fromEntries(seriesColors(unmuted))).toEqual({
    Acme: '#d9622b',
    Beta: '#d9622b',
    Core: '#123456',
  });
});

test('value coloring removes all mark paint and preserves the other mark settings', () => {
  const project = authored('column', (chart) => {
    chart.mark = { type: 'bar', fill: '#123456', stroke: '#654321', opacity: 0.5 };
    Object.assign(chart.mark, { color: '#abcdef' });
  });
  expectRefineEdit(
    project,
    { name: 'colors.setByValue', input: { scheme: 'blue' } },
    (chart) => {
      chart.mark = { type: 'bar', opacity: 0.5 };
      chart.encoding.color = { field: 'revenue', type: 'quantitative', scale: { scheme: 'blue' } };
    },
    'Color the columns by value with the Blues palette',
  );
});

test('turning value coloring off leaves category colors alone', () => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', scale: { scheme: 'green' } };
  });
  const result = run(project, 'colors.setByValue', { scheme: null });
  if (!result.ok) throw new Error(result.message);
  expect(result.project.spec).toEqual(project.spec);
});

test.each([
  'bar',
  'column',
] as const)('value coloring keeps the %s type and can be turned off', (type) => {
  const project = authored(type, (chart) => {
    chart.encoding.color = { field: 'revenue', type: 'quantitative', scale: { scheme: 'blue' } };
  });
  expect(deriveChartType(project.spec)).toBe(type);
  expectRefineEdit(
    project,
    { name: 'colors.setByValue', input: { scheme: null } },
    (chart) => {
      delete chart.encoding.color;
    },
    'Stop coloring by value',
  );
});

test.each([
  [{ domain: [0, 500] }, 'minimum'],
  [{ domain: [-5, 500] }, 'minimum'],
  [{ domain: [1, 0] }, 'maximum'],
  [{ domain: [1, -5] }, 'maximum'],
  [{ domainMax: 0 }, 'maximum'],
  [{ domainMax: -5 }, 'maximum'],
] satisfies [
  ScaleConfig,
  string,
][])('log refuses an authored non-positive bound %j', (scale, end) => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = scale;
  });
  expect(run(project, 'axis.setScaleType', { axis: 'y', type: 'log' })).toEqual({
    ok: false,
    reason: 'refused',
    message: `Log scale needs a ${end} above zero. Clear the range ${end} first.`,
  });
});

test.each([0, -5])('a log range refuses the non-positive maximum %s', (max) => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { type: 'log' };
  });
  expect(run(project, 'axis.setRange', { axis: 'y', min: null, max })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'A log scale needs a maximum above zero.',
  });
});
