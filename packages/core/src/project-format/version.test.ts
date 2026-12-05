/** Version comparisons and saved recipe kind refusals at the project boundary. */

import { describe, expect, it } from 'vitest';
import { v1Fixture } from '../../test/fixtures/v1-fixtures';
import { ProjectFormatError } from '../errors';
import { parseEnvelope } from './parse';
import { APP_VERSION, isNewerVersion, NewerProjectError } from './version';

const line = v1Fixture('line').value;

function savedRecipe(recipe: unknown, writtenBy: unknown = APP_VERSION): unknown {
  return {
    ...line,
    version: 2,
    writtenBy,
    recipe,
  };
}

function refusal(value: unknown): Error {
  try {
    parseEnvelope(value);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('parseEnvelope accepted the value.');
}

describe('writer versions for unknown recipe kinds', () => {
  it.each([
    ['0.10.0', '0.9.0', true],
    ['0.9.0', '0.10.0', false],
    ['2.0.0', '1.99.99', true],
    ['1.0.10', '1.0.9', true],
    ['1.2.3', '1.2.3', false],
    ['1.2.4-alpha.1+build', '1.2.3+build', true],
    ['1.2.3-alpha', '1.2.3+build', false],
    ['dev', '1.2.3', false],
    ['1.2.3', 'dev', false],
    ['1.2', '1.2.3', false],
    ['1.2.3', '1.2', false],
    ['1.2.3.4', '1.2.3', false],
  ])('treats %s as newer than %s: %s', (writtenBy, current, expected) => {
    expect(isNewerVersion(writtenBy, current)).toBe(expected);
  });
});

describe('saved recipe kind refusals', () => {
  it.each([
    [{ id: 'later', owner: 'data' }, 'undefined'],
    [{ kind: null }, 'null'],
    [{ kind: 7 }, '7'],
    [{ kind: false }, 'false'],
  ])('names the unrecognized kind in %j', (step, kind) => {
    const error = refusal(savedRecipe([step]));
    expect(error.constructor).toBe(ProjectFormatError);
    expect(error.message).toBe(`The recipe has a step of unknown kind “${kind}”.`);
  });

  it('cuts a long unknown kind to its first 40 characters', () => {
    const kind = `${'x'.repeat(40)}\n${'y'.repeat(200)}`;
    const error = refusal(savedRecipe([{ kind }]));
    expect(error.constructor).toBe(ProjectFormatError);
    expect(error.message).toBe(`The recipe has a step of unknown kind “${'x'.repeat(40)}…”.`);
  });

  it('quotes an unknown kind of exactly 40 characters whole', () => {
    const kind = 'k'.repeat(40);
    expect(refusal(savedRecipe([{ kind }])).message).toBe(
      `The recipe has a step of unknown kind “${kind}”.`,
    );
  });

  it('asks for an update when a newer writer saved a field this build does not read on a known kind', () => {
    const sort = {
      id: 'o',
      owner: 'data',
      kind: 'sort',
      by: [{ column: 'year', direction: 'ascending' }],
    };
    const error = refusal(savedRecipe([{ ...sort, nulls: 'first' }], '99.0.0'));
    expect(error.constructor).toBe(NewerProjectError);
    expect(error).toMatchObject({ writtenBy: '99.0.0' });
  });

  it('ignores an extra field on a known kind from this build or an older one', () => {
    const sort = {
      id: 'o',
      owner: 'data',
      kind: 'sort',
      by: [{ column: 'year', direction: 'ascending' }],
    };
    for (const writtenBy of [APP_VERSION, '0.0.1', 'dev']) {
      const project = parseEnvelope(savedRecipe([{ ...sort, nulls: 'first' }], writtenBy));
      expect(project.recipe).toEqual([{ ...sort, nulls: 'first' }]);
    }
  });

  it('accepts a newer writer whose known-kind steps carry only fields this build reads', () => {
    const sort = {
      id: 'o',
      owner: 'data',
      kind: 'sort',
      by: [{ column: 'year', direction: 'ascending' }],
    };
    expect(parseEnvelope(savedRecipe([sort], '99.0.0')).recipe).toEqual([sort]);
  });

  it('names the first unknown kind in recipe order', () => {
    const error = refusal(savedRecipe([{ kind: 'future' }, { kind: 'later' }], 'dev'));
    expect(error.constructor).toBe(ProjectFormatError);
    expect(error.message).toBe('The recipe has a step of unknown kind “future”.');
  });

  it.each([
    { step: null },
    { step: 'sort' },
    { step: 7 },
    { step: [] },
  ])('keeps the invalid recipe sentence for a non-object step $step', ({ step }) => {
    const error = refusal(savedRecipe([step], '99.0.0'));
    expect(error.constructor).toBe(ProjectFormatError);
    expect(error.message).toBe(`The project's "recipe" field must be a list of recipe steps.`);
  });

  it('refuses missing writer metadata before checking unknown kinds', () => {
    const error = refusal({
      ...line,
      version: 2,
      writtenBy: undefined,
      recipe: [{ kind: 'future' }],
    });
    expect(error.constructor).toBe(ProjectFormatError);
    expect(error.message).toBe(`The project's "writtenBy" field must be text.`);
  });
});

it.each([
  ['99.0.0', NewerProjectError, new NewerProjectError('99.0.0').message],
  [APP_VERSION, ProjectFormatError, `The project's "recipe" field must be a list of recipe steps.`],
])('refuses unknown nested derive fields from writer %s', (writtenBy, errorClass, message) => {
  const step = {
    id: 'thin',
    owner: 'data',
    kind: 'derive',
    transform: { downsample: { points: 3, x: 'year', y: 'revenue', method: 'every' } },
  };
  const error = refusal(savedRecipe([step], writtenBy));
  expect(error.constructor).toBe(errorClass);
  expect(error.message).toBe(message);
});

it('accepts a newer writer with supported nested derive fields', () => {
  const step = {
    id: 'derive',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: '+', field: 'revenue', value: 1 }, as: 'More' },
  };
  expect(parseEnvelope(savedRecipe([step], '99.0.0')).recipe).toEqual([step]);
});
