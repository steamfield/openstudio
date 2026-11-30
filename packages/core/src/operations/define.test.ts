/** Shared list and nullable input readers preserve field errors. */
import { expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { readNullable, readString, readStringList } from './define';
import { OperationInputError } from './types';

it('highlight keeps its saved values when the caller mutates the input list', () => {
  const values = ['Acme'];
  const applied = run(refineProject('bar'), 'colors.setHighlight', { values });
  if (!applied.ok) throw new Error(applied.message);
  const saved = structuredClone(applied);
  values.push('Beta');
  values[0] = 'Core';
  expect(applied).toEqual(saved);
});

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
