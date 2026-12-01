import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { OperationInputError } from '../operations/types';
import { CANDIDATE_TOOL, parseCandidateInput } from './candidate';

const validate = new Ajv().compile(CANDIDATE_TOOL.input);

it.each([
  { title: 'Revenue by company', caption: 'Compares each company' },
  { title: 'T'.repeat(80), caption: 'C'.repeat(60) },
])('accepts and describes a title and caption within their limits', (input) => {
  expect(parseCandidateInput(input)).toEqual(input);
  expect(validate(input)).toBe(true);
});

it.each([
  [{ caption: 'Compares each company' }, '“title” must be text.'],
  [{ title: 'Revenue by company' }, '“caption” must be text.'],
  [{ title: '', caption: 'Compares' }, '“title” must be 1 to 80 characters; it has 0.'],
  [{ title: 'Revenue', caption: '' }, '“caption” must be 1 to 60 characters; it has 0.'],
  [
    { title: 'T'.repeat(81), caption: 'Compares' },
    '“title” must be 1 to 80 characters; it has 81.',
  ],
  [
    { title: 'Revenue', caption: 'C'.repeat(61) },
    '“caption” must be 1 to 60 characters; it has 61.',
  ],
  [{ title: '   ', caption: 'Compares' }, '“title” must contain more than spaces.'],
  [{ title: 'Revenue', caption: ' \n ' }, '“caption” must contain more than spaces.'],
  [{ title: 42, caption: 'Compares' }, '“title” must be text.'],
  [null, '“title” must be text.'],
])('refuses %j with a message naming the field', (input, message) => {
  expect(() => parseCandidateInput(input)).toThrow(new OperationInputError(message));
  expect(validate(input)).toBe(false);
});
