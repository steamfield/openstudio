/** Shared list and nullable input readers preserve field errors. */
import { expect, it } from 'vitest';
import { readNullable, readString, readStringList } from './define';
import { OperationInputError } from './types';

it('reads lists of text including empty and nested lists', () => {
  expect(readStringList({ values: ['A', 'B'] }, 'values')).toEqual(['A', 'B']);
  expect(readStringList({ changes: { values: [] } }, ['changes', 'values'])).toEqual([]);
});
it.each([undefined, null, 'A', ['A', 1]])('rejects a non-text list %j', (values) => {
  expect(() => readStringList({ values }, 'values')).toThrow(
    new OperationInputError('“values” must be a list of text.'),
  );
});
it('returns null only for an explicit null and otherwise uses the reader', () => {
  expect(readNullable({ scheme: null }, 'scheme', readString)).toBeNull();
  expect(readNullable({ scheme: 'blue' }, 'scheme', readString)).toBe('blue');
  expect(() => readNullable({}, 'scheme', readString)).toThrow('“scheme” must be text.');
  expect(() => readNullable({ scheme: 1 }, 'scheme', readString)).toThrow('“scheme” must be text.');
});
