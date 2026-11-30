/** JSON comparison and edit-boundary contracts. */
import { expect, test } from 'vitest';
import { changedPointers, isTouched } from './json-pointers';

test('compares nested additions and removals with escaped keys', () => {
  expect(
    changedPointers({ encoding: { 'a/b~c': { old: 1 } } }, { encoding: { 'a/b~c': { next: 2 } } }),
  ).toEqual(['/encoding/a~1b~0c/old', '/encoding/a~1b~0c/next']);
  expect(changedPointers({}, { nested: { value: 1 } })).toEqual(['/nested/value']);
  expect(changedPointers({ nested: { value: 1 } }, {})).toEqual(['/nested/value']);
});
test('compares arrays and primitives whole and preserves unchanged values', () => {
  expect(changedPointers({ values: [1, 2], same: null }, { values: [1, 3], same: null })).toEqual([
    '/values',
  ]);
  expect(changedPointers({ value: 1 }, { value: { child: 2 } })).toEqual(['/value']);
  expect(changedPointers({ same: [1] }, { same: [1] })).toEqual([]);
});
test('bounds touches at pointer segments', () => {
  expect(isTouched('/mark', ['/mark'])).toBe(true);
  expect(isTouched('/mark/fill', ['/mark'])).toBe(true);
  expect(isTouched('/marks', ['/mark'])).toBe(false);
  expect(isTouched('/mark', ['/mark/fill'])).toBe(false);
  expect(isTouched('/encoding/x', [])).toBe(false);
});
