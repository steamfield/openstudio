import { expect, it } from 'vitest';
import { demoEntry } from './registry';

it('names an unknown demo id in its RangeError', () => {
  expect(() => demoEntry('nope')).toThrow(RangeError);
  expect(() => demoEntry('nope')).toThrow(new RangeError('There is no demo named "nope".'));
});
