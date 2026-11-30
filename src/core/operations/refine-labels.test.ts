/** Label formatting, affixes and placement contracts. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored, expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';

test.each([
  [{ prefix: '$', suffix: 'bn' }, 'Set label prefix to “$” and suffix to “bn”'],
  [{ format: ',.0f' }, 'Set label format to “,.0f”'],
  [
    { format: ',.0f', prefix: '$', suffix: 'bn' },
    'Set label format to “,.0f”, prefix to “$” and suffix to “bn”',
  ],
] as const)('sets label fields %j while preserving color', (input, label) => {
  expectRefineEdit(
    refineProject('bar'),
    { name: 'labels.setFormat', input },
    (chart) => {
      chart.labels = { color: '#333333', ...input };
    },
    label,
  );
});
test.each(['prefix', 'suffix', 'format'] as const)('clears the label %s alone', (key) => {
  const project = authored('bar', (chart) => {
    chart.labels = { color: '#333333', prefix: '$', suffix: 'bn', format: ',.0f' };
  });
  expectRefineEdit(
    project,
    { name: 'labels.setFormat', input: { [key]: '' } },
    (chart) => {
      if (typeof chart.labels === 'object') delete chart.labels[key];
    },
    `Clear the label ${key}`,
  );
});
test('names a cleared prefix alongside a new format', () => {
  const project = authored('bar', (chart) => {
    chart.labels = { color: '#333333', prefix: '$' };
  });
  expectRefineEdit(
    project,
    { name: 'labels.setFormat', input: { format: ',.0f', prefix: '' } },
    (chart) => {
      chart.labels = { color: '#333333', format: ',.0f' };
    },
    'Set label format to “,.0f” and no prefix',
  );
});
test.each([
  ['inside', 'Place labels inside the bars'],
  ['outside', 'Place labels outside the bars'],
  ['adaptive', 'Place labels automatically'],
] as const)('sets %s bar label placement', (placement, label) => {
  expectRefineEdit(
    refineProject('bar'),
    { name: 'labels.setPlacement', input: { placement } },
    (chart) => {
      chart.labels = { color: '#333333', placement };
    },
    label,
  );
});
test('names columns in the label placement undo', () => {
  expectRefineEdit(
    refineProject('column'),
    { name: 'labels.setPlacement', input: { placement: 'inside' } },
    (chart) => {
      chart.labels = { color: '#333333', placement: 'inside' };
    },
    'Place labels inside the columns',
  );
});
test.each([
  [
    'bar',
    'labels.setFormat',
    { format: '.1%%' },
    'input',
    '“.1%%” is not a number format, such as ,.1f.',
  ],
  [
    'pie',
    'labels.setFormat',
    { prefix: '$' },
    'refused',
    'Slice labels take a number format only, not a prefix or suffix.',
  ],
  [
    'line',
    'labels.setFormat',
    { format: ',.0f' },
    'refused',
    'Label format does not apply to a line chart.',
  ],
  [
    'dot',
    'labels.setPlacement',
    { placement: 'inside' },
    'refused',
    'Label placement does not apply to a dot plot.',
  ],
] as const)('rejects %s %s %j', (type, name, input, reason, message) => {
  expect(run(refineProject(type), name, input)).toEqual({ ok: false, reason, message });
});
test.each([
  'labels.setFormat',
  'labels.setPlacement',
] as const)('%s requires visible labels', (name) => {
  const project = authored('bar', (chart) => {
    chart.labels = false;
  });
  expect(
    run(project, name, name === 'labels.setFormat' ? { format: ',.0f' } : { placement: 'inside' }),
  ).toEqual({ ok: false, reason: 'refused', message: 'Show value labels first.' });
});
