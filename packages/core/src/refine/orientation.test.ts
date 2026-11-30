/** Shared orientation keeps bar and column wording consistent. */
import { expect, test } from 'vitest';
import { refineProject } from '../../test/fixtures/refine-projects';
import { chartOf } from '../spec-kind';
import { itemNoun, valueAxisOf } from './orientation';

test.each([
  ['bar', 'x', 'bar', 'bars'],
  ['column', 'y', 'column', 'columns'],
  ['point', 'y', 'column', 'columns'],
] as const)('%s uses the %s value axis', (type, axis, singular, plural) => {
  const chart = chartOf(refineProject(type).spec);
  if (!chart) throw new Error('Expected chart.');
  expect([valueAxisOf(chart), itemNoun(chart), itemNoun(chart, true)]).toEqual([
    axis,
    singular,
    plural,
  ]);
});
