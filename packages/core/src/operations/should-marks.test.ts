/** Interpolation, point and label contracts preserve unrelated authored settings. */
import { expect, test } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { newProject } from '../project';

test.each([
  ['linear', 'Draw straight lines'],
  ['step', 'Draw stepped lines'],
  ['monotone', 'Draw smooth lines'],
] as const)('sets %s interpolation', (curve, label) => {
  const project = authored('line', (chart) => {
    chart.mark = { type: 'line', interpolate: curve === 'step' ? 'linear' : 'step' };
  });
  expectRefineEdit(
    project,
    { name: 'lines.setInterpolation', input: { curve } },
    (chart) => {
      chart.mark = curve === 'monotone' ? { type: 'line' } : { type: 'line', interpolate: curve };
    },
    label,
  );
});
test.each([
  ['all', true, 'Show points on the lines'],
  ['endpoints', 'endpoints', 'Show points at the line ends'],
] as const)('sets %s chart-level points', (choice, point, label) => {
  expectRefineEdit(
    refineProject('line'),
    { name: 'lines.setPoints', input: { choice } },
    (chart) => {
      chart.mark = { type: 'line', point };
    },
    label,
  );
});
test('none clears chart and series point settings and removes empty series entries', () => {
  const project = authored('line', (chart) => {
    chart.mark = { type: 'line', point: true };
    chart.seriesStyles = { Acme: { showPoints: true }, Beta: { showPoints: true, opacity: 0.5 } };
  });
  expectRefineEdit(
    project,
    { name: 'lines.setPoints', input: { choice: 'none' } },
    (chart) => {
      chart.mark = { type: 'line' };
      chart.seriesStyles = { Beta: { opacity: 0.5 } };
    },
    'Hide points on the lines',
  );
});
test.each([true, false])('labels highlighted bars only %s', (on) => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
    chart.labels = { color: '#333333', ...(on ? {} : { highlightedOnly: true }) };
  });
  expectRefineEdit(
    project,
    { name: 'labels.setHighlightedOnly', input: { on } },
    (chart) => {
      chart.labels = { color: '#333333', ...(on ? { highlightedOnly: true } : {}) };
    },
    on ? 'Label only highlighted bars' : 'Label every bar',
  );
});
test.each([
  [false, true, 'Show value labels first.'],
  [true, false, 'Turn on highlight first.'],
] as const)('highlight-only labels require shown %s and highlight %s', (shown, highlight, message) => {
  const project = authored('bar', (chart) => {
    chart.labels = shown;
    if (highlight)
      chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
  });
  expect(run(project, 'labels.setHighlightedOnly', { on: true })).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});
test('endpoint affixes preserve the number format and clear independently', () => {
  const project = newProject(structuredClone(revenueSpec));
  expectRefineEdit(
    project,
    { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: 'bn' } },
    (chart) => {
      chart.endpointLabels = { format: '$,.0f', prefix: '$', suffix: 'bn' };
    },
    'Set the endpoint label prefix to “$” and suffix to “bn”',
  );
  const withAffixes = newProject({
    ...structuredClone(revenueSpec),
    endpointLabels: { format: '$,.0f', prefix: '$', suffix: 'bn' },
  });
  expectRefineEdit(
    withAffixes,
    { name: 'labels.setEndpointAffixes', input: { prefix: '', suffix: '' } },
    (chart) => {
      chart.endpointLabels = { format: '$,.0f' };
    },
    'Clear the endpoint label prefix and suffix',
  );
});
test('endpoint affixes normalize true and refuse false', () => {
  const enabled = authored('line', (chart) => {
    chart.endpointLabels = true;
  });
  expectRefineEdit(
    enabled,
    { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: 'bn' } },
    (chart) => {
      chart.endpointLabels = { show: true, prefix: '$', suffix: 'bn' };
    },
    'Set the endpoint label prefix to “$” and suffix to “bn”',
  );
  expect(
    run(
      authored('line', (chart) => {
        chart.endpointLabels = false;
      }),
      'labels.setEndpointAffixes',
      { prefix: '$', suffix: 'bn' },
    ),
  ).toEqual({ ok: false, reason: 'refused', message: 'Show endpoint labels first.' });
});
test('pie labels accept prefix affixes', () => {
  expectRefineEdit(
    refineProject('pie'),
    { name: 'labels.setFormat', input: { prefix: '$' } },
    (chart) => {
      chart.labels = { color: '#333333', prefix: '$' };
    },
    'Set label prefix to “$”',
  );
});
