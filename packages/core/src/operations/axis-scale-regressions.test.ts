/** Regression coverage for axis input errors through the operation interface. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';

test.each([
  '5',
  false,
  undefined,
  Number.NaN,
  Number.POSITIVE_INFINITY,
])('invalid tick count %s explains the whole-number constraint', (count) => {
  expect(run(refineProject('line'), 'axis.setTickCount', { axis: 'y', count })).toEqual({
    ok: false,
    reason: 'input',
    message: '“count” must be a whole number of at least 2.',
  });
});
