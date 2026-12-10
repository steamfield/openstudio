/** The scaffold parses new operation inputs and exposes their final undo labels. */
import { expect, test } from 'vitest';
import { refineProject } from '../../test/fixtures/refine-projects';
import { operations } from './registry';

test.each([
  ['axis.setScaleType', { axis: 'y', type: 'log' }, 'Use a log scale on the vertical axis'],
  ['axis.setScaleType', { axis: 'x', type: 'linear' }, 'Use a linear scale on the horizontal axis'],
  ['axis.setTickStep', { axis: 'y', step: 100 }, 'Show a tick every 100 on the vertical axis'],
  [
    'axis.setTickStep',
    { axis: 'y', step: null },
    'Use automatic tick spacing on the vertical axis',
  ],
  ['colors.setByValue', { scheme: 'blue' }, 'Color the bars by value with the Blues palette'],
  ['colors.setByValue', { scheme: null }, 'Stop coloring by value'],
  ['colors.setHighlightColor', { color: '#d9622b' }, 'Set the highlight color to #d9622b'],
  ['lines.setInterpolation', { curve: 'linear' }, 'Draw straight lines'],
  ['lines.setInterpolation', { curve: 'step' }, 'Draw stepped lines'],
  ['lines.setInterpolation', { curve: 'monotone' }, 'Draw smooth lines'],
  ['lines.setPoints', { choice: 'all' }, 'Show points on the lines'],
  ['lines.setPoints', { choice: 'endpoints' }, 'Show points at the line ends'],
  ['lines.setPoints', { choice: 'none' }, 'Hide points on the lines'],
  ['labels.setHighlightedOnly', { on: true }, 'Label only highlighted bars'],
  ['labels.setHighlightedOnly', { on: false }, 'Label every bar'],
  [
    'labels.setEndpointAffixes',
    { prefix: '$', suffix: 'bn' },
    'Set the endpoint label prefix to “$” and suffix to “bn”',
  ],
  [
    'labels.setEndpointAffixes',
    { prefix: '', suffix: '' },
    'Clear the endpoint label prefix and suffix',
  ],
] as const)('%s parses %j and names its undo', (name, input, label) => {
  const operation = operations[name];
  const project = refineProject('bar');
  const parsed = operation.parse(input);
  expect(parsed).toEqual(input);
  expect(operation.label(parsed, project, project)).toBe(label);
});
test.each([
  ['axis.setScaleType', { axis: 'z', type: 'log' }, '“axis” must be one of x, y; received "z".'],
  [
    'axis.setScaleType',
    { axis: 'y', type: 'sqrt' },
    '“type” must be one of linear, log; received "sqrt".',
  ],
  ['axis.setTickStep', { axis: 'y', step: 0 }, 'Use a tick interval above 0.'],
  ['axis.setTickStep', { axis: 'y', step: -1 }, 'Use a tick interval above 0.'],
  ['axis.setTickStep', { axis: 'y', step: Infinity }, '“step” must be a finite number.'],
  [
    'lines.setInterpolation',
    { curve: 'basis' },
    '“curve” must be one of monotone, linear, step; received "basis".',
  ],
  [
    'lines.setPoints',
    { choice: 'some' },
    '“choice” must be one of none, all, endpoints; received "some".',
  ],
  ['labels.setHighlightedOnly', { on: 1 }, '“on” must be true or false.'],
  ['labels.setEndpointAffixes', { prefix: '$' }, '“suffix” must be text.'],
  [
    'colors.setHighlightColor',
    { color: 'orange' },
    '“color” must be a hex color: # followed by three or six hex digits.',
  ],
] as const)('%s rejects invalid input %j', (name, input, message) => {
  expect(() => operations[name].parse(input)).toThrow(message);
});
