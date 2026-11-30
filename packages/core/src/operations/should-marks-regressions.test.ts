/** Authored mark and label shapes survive the Should controls. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { changedPointers, isTouched } from '../../test/json-pointers';
import { REFINE_CONTROLS } from '../refine/controls';
import { chartOf } from '../spec-kind';
import type { OperationCall } from './types';

test.each([
  ['lines.setInterpolation', { curve: 'linear' }, 'Line interpolation'],
  ['lines.setPoints', { choice: 'all' }, 'Point symbols'],
] as const)('%s refuses area charts', (name, input, setting) => {
  expect(run(refineProject('area'), name, input)).toEqual({
    ok: false,
    reason: 'refused',
    message: `${setting} does not apply to an area chart.`,
  });
});

test.each([
  { name: 'lines.setInterpolation', input: { curve: 'linear' } },
  { name: 'lines.setPoints', input: { choice: 'endpoints' } },
  { name: 'labels.setHighlightedOnly', input: { on: true } },
  { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: '' } },
] satisfies OperationCall[])('$name bounds normalization of shorthand settings', (call) => {
  const project = authored('line', (chart) => {
    chart.mark = 'line';
    chart.endpointLabels = true;
  });
  const beforeProject =
    call.name === 'labels.setHighlightedOnly'
      ? authored('bar', (chart) => {
          chart.labels = true;
          chart.encoding.color = { field: 'company', type: 'nominal', highlight: 'Acme' };
        })
      : project;
  const before = chartOf(beforeProject.spec);
  const applied = run(beforeProject, call.name, call.input);
  if (!before || !applied.ok) throw new Error('Expected a successful chart edit.');
  const after = chartOf(applied.project.spec);
  if (!after) throw new Error('Expected a chart.');
  const control = REFINE_CONTROLS[call.name];
  expect(control.read(after, call.input)).toEqual(call.input);
  expect(
    changedPointers(before, after).filter(
      (path) => !isTouched(path, control.touches(before, call.input)),
    ),
  ).toEqual([]);
});

test('line interpolation preserves authored mark paint and width', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', stroke: '#123456', strokeWidth: 4, point: true };
    }),
    { name: 'lines.setInterpolation', input: { curve: 'step' } },
    (chart) => {
      chart.mark = {
        type: 'line',
        stroke: '#123456',
        strokeWidth: 4,
        point: true,
        interpolate: 'step',
      };
    },
    'Draw stepped lines',
  );
});

test('hiding points clears false overrides while preserving other series and mark settings', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', point: 'endpoints', interpolate: 'linear', strokeWidth: 4 };
      chart.seriesStyles = {
        Acme: { showPoints: false },
        Beta: { showPoints: true, lineStyle: 'dotted' },
        Other: { opacity: 0.5 },
      };
    }),
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line', interpolate: 'linear', strokeWidth: 4 };
      chart.seriesStyles = { Beta: { lineStyle: 'dotted' }, Other: { opacity: 0.5 } };
    },
    'Hide points on the lines',
  );
});

test('hiding points without series styles does not create them', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', point: true };
      delete chart.seriesStyles;
    }),
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line' };
    },
    'Hide points on the lines',
  );
});

test('hiding points preserves styles for series named like object properties', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.mark = { type: 'line', point: true };
      chart.seriesStyles = { ['__proto__']: { opacity: 0.5, showPoints: true } };
    }),
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line' };
      chart.seriesStyles = { ['__proto__']: { opacity: 0.5 } };
    },
    'Hide points on the lines',
  );
});

test('highlight-only labels refuse an authored none density', () => {
  const project = authored('bar', (chart) => {
    chart.labels = { density: 'none' };
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
  });
  expect(run(project, 'labels.setHighlightedOnly', { on: true })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Show value labels first.',
  });
});

test('label every bar clears highlighted-only labels after highlight is removed', () => {
  expectRefineEdit(
    authored('bar', (chart) => {
      chart.labels = { color: '#333333', highlightedOnly: true };
    }),
    { name: 'labels.setHighlightedOnly', input: { on: false } },
    (chart) => {
      chart.labels = { color: '#333333' };
    },
    'Label every bar',
  );
});

test('endpoint affixes refuse an authored hidden configuration', () => {
  const project = authored('line', (chart) => {
    chart.endpointLabels = { show: false, format: ',.0f' };
  });
  expect(run(project, 'labels.setEndpointAffixes', { prefix: '$', suffix: '' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Show endpoint labels first.',
  });
});

test('endpoint affixes clear a prefix independently while retaining authored settings', () => {
  expectRefineEdit(
    authored('line', (chart) => {
      chart.endpointLabels = { show: true, format: ',.0f', prefix: '$', suffix: 'bn' };
    }),
    { name: 'labels.setEndpointAffixes', input: { prefix: '', suffix: 'm' } },
    (chart) => {
      chart.endpointLabels = { show: true, format: ',.0f', suffix: 'm' };
    },
    'Set the endpoint label suffix to “m”',
  );
});
