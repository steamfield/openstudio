/** Edge cases for numeric scales and preserving authored highlight palettes. */
import { resolveTheme, type ScaleConfig, SEQUENTIAL_PALETTES } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType } from '../chart-type';
import { AXIS_SCALE_CONTROLS } from '../refine/axis-scale-controls';
import { COLOR_CONTROLS, colorModeOf } from '../refine/color-controls';
import { seriesColors } from '../series-style';
import { chartOf } from '../spec-kind';

test('a log scale is set and linear clears an empty scale', () => {
  expectRefineEdit(
    refineProject('line'),
    { name: 'axis.setScaleType', input: { axis: 'y', type: 'log' } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.scale = { type: 'log' };
    },
    'Use a log scale on the vertical axis',
  );
  expectRefineEdit(
    authored('line', (chart) => {
      if (chart.encoding.y) chart.encoding.y.scale = { type: 'log' };
    }),
    { name: 'axis.setScaleType', input: { axis: 'y', type: 'linear' } },
    (chart) => {
      if (chart.encoding.y) delete chart.encoding.y.scale;
    },
    'Use a linear scale on the vertical axis',
  );
});

test.each([1, 3])('log refuses %i non-positive values', (count) => {
  const project = authored('line', (chart) => {
    chart.data = chart.data.map((row, index) => ({
      ...row,
      revenue: index < count ? -index : index === count ? null : 10,
    }));
  });
  expect(run(project, 'axis.setScaleType', { axis: 'y', type: 'log' })).toEqual({
    ok: false,
    reason: 'refused',
    message: `Log scale needs values above zero. ${count} ${count === 1 ? 'value is' : 'values are'} zero or below.`,
  });
});

test.each([
  ['y', { domainMin: 0 }, 'Log scale needs a minimum above zero. Clear the range minimum first.'],
  ['x', undefined, 'Log scale applies to number axes.'],
] as const)('log refuses %s with scale %j', (axis, scale, message) => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = scale;
  });
  expect(run(project, 'axis.setScaleType', { axis, type: 'log' })).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});

test('a log range cannot start at zero', () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { type: 'log' };
  });
  expect(run(project, 'axis.setRange', { axis: 'y', min: 0, max: null })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'A log scale needs a minimum above zero.',
  });
});

test('tick intervals replace tick counts and automatic removes only the interval', () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.axis = { tickCount: 5, labelAngle: -45 };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setTickStep', input: { axis: 'y', step: 100 } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.axis = { tickStep: 100, labelAngle: -45 };
    },
    'Show a tick every 100 on the vertical axis',
  );
  const stepped = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.axis = { tickStep: 100, labelAngle: -45 };
  });
  expectRefineEdit(
    stepped,
    { name: 'axis.setTickStep', input: { axis: 'y', step: null } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.axis = { labelAngle: -45 };
    },
    'Use automatic tick spacing on the vertical axis',
  );
});

test('a tick count replaces an existing interval', () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.axis = { tickStep: 100, labelAngle: -45 };
  });
  expectRefineEdit(
    project,
    { name: 'axis.setTickCount', input: { axis: 'y', count: 5 } },
    (chart) => {
      if (chart.encoding.y) chart.encoding.y.axis = { tickCount: 5, labelAngle: -45 };
    },
    'Show about 5 ticks on the vertical axis',
  );
});

test.each([
  ['x', false, 'Tick intervals apply to number axes.'],
  ['y', true, 'Show the vertical axis first.'],
] as const)('tick interval refuses %s hidden %s', (axis, hidden, message) => {
  const project = authored('line', (chart) => {
    if (hidden && chart.encoding.y) chart.encoding.y.axis = false;
  });
  expect(run(project, 'axis.setTickStep', { axis, step: 100 })).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});

test.each(['bar', 'column'] as const)('colors %s by value and compiles', (type) => {
  const project = authored(type, (chart) => {
    chart.mark = { type: 'bar', fill: '#123456' };
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
  });
  const result = run(project, 'colors.setByValue', { scheme: 'blue' });
  if (!result.ok) throw new Error(result.message);
  const chart = chartOf(result.project.spec);
  if (!chart) throw new Error('Expected chart');
  expect(result.label).toBe(
    `Color the ${type === 'bar' ? 'bars' : 'columns'} by value with the Blues palette`,
  );
  expect(chart.mark).toEqual({ type: 'bar' });
  expect(chart.encoding.color).toEqual({
    field: 'revenue',
    type: 'quantitative',
    scale: { scheme: 'blue' },
  });
  expect(colorModeOf(chart)).toBe('value');
  expect(() => compileChart(chart, { width: 680, height: 500 })).not.toThrow();
  expect(run(result.project, 'colors.setByValue', { scheme: null })).toEqual({
    ok: true,
    project,
    label: 'Stop coloring by value',
  });
});

test('value palettes reject diverging schemes', () => {
  expect(run(refineProject('bar'), 'colors.setByValue', { scheme: 'redBlue' })).toEqual({
    ok: false,
    reason: 'input',
    message: `“scheme” must be one of ${Object.keys(SEQUENTIAL_PALETTES).join(', ')}; received "redBlue".`,
  });
});

test('highlight color freezes unmuted category colors while keeping the highlight', () => {
  const base = authored('bar', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', legend: null };
  });
  const chart = chartOf(base.spec);
  if (!chart) throw new Error('Expected chart');
  const colors = seriesColors(chart);
  const names = [...colors.keys()];
  expect(names).toEqual(['Acme', 'Beta', 'Core']);
  const project = authored('bar', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', legend: null, highlight: ['Acme'] };
  });
  expectRefineEdit(
    project,
    { name: 'colors.setHighlightColor', input: { color: '#d9622b' } },
    (chart) => {
      chart.encoding.color = {
        field: 'company',
        type: 'nominal',
        legend: null,
        highlight: ['Acme'],
        scale: {
          domain: names,
          range: names.map((name) => (name === 'Acme' ? '#d9622b' : (colors.get(name) ?? ''))),
        },
      };
    },
    'Set the highlight color to #d9622b',
    { field: 'company', names: ['Acme'] },
  );
});

test('highlight color requires a highlight', () => {
  expect(run(refineProject('bar'), 'colors.setHighlightColor', { color: '#d9622b' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Turn on highlight first.',
  });
});

test('a series color under highlight freezes non-gray colors and retains highlight', () => {
  const base = refineProject('line');
  const chart = chartOf(base.spec);
  if (!chart) throw new Error('Expected chart');
  const colors = seriesColors(chart);
  const names = [...colors.keys()];
  const project = authored('line', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
  });
  expectRefineEdit(
    project,
    { name: 'colors.setSeriesColor', input: { ref: 'series:Acme', color: '#d9622b' } },
    (chart) => {
      chart.encoding.color = {
        field: 'company',
        type: 'nominal',
        highlight: ['Acme'],
        scale: {
          domain: names,
          range: names.map((name) => (name === 'Acme' ? '#d9622b' : (colors.get(name) ?? ''))),
        },
      };
    },
    'Set the Acme series color to #d9622b',
    { field: 'company', names: ['Acme'] },
  );
});

test('the engine renders highlighted range colors and mutes the others', () => {
  const chart = chartOf(
    authored('line', (chart) => {
      chart.encoding.color = {
        field: 'company',
        type: 'nominal',
        highlight: ['Acme'],
        scale: { domain: ['Acme', 'Beta'], range: ['#123456', '#654321'] },
      };
    }).spec,
  );
  if (!chart) throw new Error('Expected chart');
  expect(Object.fromEntries(seriesColors(chart))).toEqual({
    Acme: '#123456',
    Beta: resolveTheme(chart.theme).colors.muted,
  });
});

test.each([NaN, Infinity, -Infinity])(
  'log refuses a value that is not finite and above zero: %s',
  (value) => {
    const project = authored('line', (chart) => {
      chart.data[0].revenue = value;
    });
    expect(run(project, 'axis.setScaleType', { axis: 'y', type: 'log' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Log scale needs finite numbers. Check the revenue column.',
    });
  },
);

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
    { field: 'company', names: ['Core', 'Beta', 'Acme'] },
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
  const value = run(project, 'colors.setByValue', { scheme: 'blue' });
  if (!value.ok) throw Error(value.message);
  expect(value.label).toBe('Color the columns by value with the Blues palette');
  const chart = chartOf(value.project.spec);
  expect(chart?.mark).toEqual({ type: 'bar', opacity: 0.5 });
  expect(chart?.encoding.color).toEqual({
    field: 'revenue',
    type: 'quantitative',
    scale: { scheme: 'blue' },
  });
  // OpenChart rejects the obsolete "color" key. Only its supported paint can come back.
  const back = run(value.project, 'colors.setByValue', { scheme: null });
  if (!back.ok) throw Error(back.message);
  expect(back.label).toBe('Stop coloring by value');
  expect(chartOf(back.project.spec)?.mark).toEqual({
    type: 'bar',
    fill: '#123456',
    stroke: '#654321',
    opacity: 0.5,
  });
});

test('turning value coloring off leaves category colors alone', () => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', scale: { scheme: 'green' } };
  });
  const result = run(project, 'colors.setByValue', { scheme: null });
  if (!result.ok) throw new Error(result.message);
  expect(result.project.spec).toEqual(project.spec);
});

test.each(['bar', 'column'] as const)(
  'value coloring keeps the %s type and can be turned off',
  (type) => {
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
  },
);

test.each([
  [{ domain: [0, 500] }, 'minimum'],
  [{ domain: [-5, 500] }, 'minimum'],
  [{ domain: [1, 0] }, 'maximum'],
  [{ domain: [1, -5] }, 'maximum'],
  [{ domainMax: 0 }, 'maximum'],
  [{ domainMax: -5 }, 'maximum'],
] satisfies [ScaleConfig, string][])(
  'log refuses an authored non-positive bound %j',
  (scale, end) => {
    const project = authored('line', (chart) => {
      if (chart.encoding.y) chart.encoding.y.scale = scale;
    });
    expect(run(project, 'axis.setScaleType', { axis: 'y', type: 'log' })).toEqual({
      ok: false,
      reason: 'refused',
      message: `Log scale needs a ${end} above zero. Clear the range ${end} first.`,
    });
  },
);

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
