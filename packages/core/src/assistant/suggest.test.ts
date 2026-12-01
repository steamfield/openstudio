import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { fixture } from '../../test/assistant-fixtures';
import { OperationInputError } from '../operations/types';
import { checkFigures } from './figures';
import { parseSuggestInput, SUGGEST_TOOL } from './suggest';

it.each([
  { field: 'title', options: ['One'] },
  { field: 'description', options: ['One', 'Two'] },
  { field: 'note', options: ['One', 'Two', 'Three'] },
  { field: 'alt', options: ['One'] },
])('accepts and describes $field options', (input) => {
  expect(parseSuggestInput(input)).toEqual(input);
  expect(new Ajv().compile(SUGGEST_TOOL.input)(input)).toBe(true);
});

it.each([
  { field: 'title', options: [] },
  { field: 'title', options: ['a', 'b', 'c', 'd'] },
  { field: 'other', options: ['a'] },
  { field: 'title', options: [42] },
  { field: 'title', options: null },
])('refuses invalid suggestion input $field $options', (input) => {
  expect(() => parseSuggestInput(input)).toThrow(OperationInputError);
});

it.each([[''], ['   ']])('refuses a blank option %j and names it', (option) => {
  const input = { field: 'title', options: ['Annual revenue', option] };
  expect(() => parseSuggestInput(input)).toThrow(
    new OperationInputError('“options[1]” must contain more than spaces.'),
  );
  expect(new Ajv().compile(SUGGEST_TOOL.input)(input)).toBe(false);
});

it('checks each suggested option for invented figures', () => {
  const input = parseSuggestInput({ field: 'title', options: ['Revenue was 9999'] });
  expect(checkFigures(input.options[0], { project: fixture('revenue'), computed: [] })).toEqual({
    ok: false,
    figure: '9999',
    message: expect.stringMatching(/(?:“9999”|"9999"|'9999')/),
  });
});
