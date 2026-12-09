/** Saved project field refusals and hidden derive reads at the parsing boundary. */
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { ProjectFormatError } from '../errors';
import { newProject, parseProject, prepareProject, serializeProject } from '../project';
import { parseEnvelope } from './parse';

/** Each rule a version 2 envelope's own fields must meet, with the sentence that names it. */

const WRITTEN_BY = `The project's "writtenBy" field must be text.`;
const RECIPE = `The project's "recipe" field must be a list of recipe steps.`;
const ONE_SUMMARY = 'A recipe can have only one summarize step.';
const PUBLISHED = `The project's "published" field must name the columns to publish.`;

const filterStep = {
  id: 'step-1',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'company', op: 'equals', value: 'Apple' }],
};
const summarizeStep = {
  id: 'step-2',
  owner: 'data',
  kind: 'summarize',
  groupby: ['year'],
  field: 'revenue',
  op: 'sum',
};

const sortStep = {
  id: 'sort',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'year', direction: 'ascending' }],
};

/** A version 2 file as this build saves it, read back as JSON. */
function savedFile(): Record<string, unknown> {
  return JSON.parse(serializeProject(newProject(revenueSpec)));
}

/** The saved file with `fields` replaced. */
function withFields(fields: Record<string, unknown>): Record<string, unknown> {
  return { ...savedFile(), ...fields };
}

/** The message `parseEnvelope(value)` throws, or null when it reads the value. */
function refusalOf(value: unknown): string | null {
  try {
    parseEnvelope(value);
    return null;
  } catch (error) {
    if (error instanceof Error) return error.message;
    throw error;
  }
}

describe('project format: version 2 field refusals', () => {
  it.each([
    ['only a hole', new Array(1)],
    ['a sort followed by a hole', Object.assign(new Array(2), { 0: sortStep })],
    ['a hole followed by a sort', Object.assign(new Array(2), { 1: sortStep })],
  ])('refuses a recipe holding %s', (_name, recipe) => {
    const value = withFields({ recipe });
    expect(() => parseEnvelope(value)).toThrowError(ProjectFormatError);
    expect(() => parseEnvelope(value)).toThrowError(new ProjectFormatError(RECIPE));
  });

  it('refuses a spec carrying CSS in a color, in OpenChart’s words', () => {
    const file = savedFile();
    const spec = file.spec as Record<string, unknown>;
    const value = { ...file, spec: { ...spec, theme: { colors: { background: 'red;x:url(a)' } } } };
    expect(() => parseEnvelope(value)).toThrowError(ProjectFormatError);
    expect(refusalOf(value)).toBe(
      'theme.colors.background "red;x:url(a)" is not allowed: colors may not contain CSS declarations or resource references.',
    );
  });

  it('names an unknown kind saved by this build', () => {
    const value = withFields({ recipe: [{ ...summarizeStep, kind: 'pivot' }] });
    expect(() => parseEnvelope(value)).toThrowError(ProjectFormatError);
    expect(() => parseEnvelope(value)).toThrowError(
      new ProjectFormatError('The recipe has a step of unknown kind “pivot”.'),
    );
  });

  it.each<[string, Record<string, unknown>, string | null]>([
    ['a numeric writtenBy', { writtenBy: 2 }, WRITTEN_BY],
    ['a missing writtenBy', { writtenBy: undefined }, WRITTEN_BY],
    ['a recipe that is not a list', { recipe: { steps: [] } }, RECIPE],
    ['a recipe holding text', { recipe: ['filter'] }, RECIPE],
    ['a step with an unknown owner', { recipe: [{ ...filterStep, owner: 'grid' }] }, RECIPE],
    ['a step without an id', { recipe: [{ ...filterStep, id: 7 }] }, RECIPE],
    ['a filter with an unknown match', { recipe: [{ ...filterStep, match: 'some' }] }, RECIPE],
    [
      'a filter with a numeric condition value',
      { recipe: [{ ...filterStep, conditions: [{ column: 'year', op: 'equals', value: 2021 }] }] },
      RECIPE,
    ],
    [
      'a filter with an unknown condition op',
      {
        recipe: [{ ...filterStep, conditions: [{ column: 'year', op: 'contains', value: '20' }] }],
      },
      RECIPE,
    ],
    ['a summary with no groupby', { recipe: [{ ...summarizeStep, groupby: [] }] }, RECIPE],
    ['a summary with an unknown op', { recipe: [{ ...summarizeStep, op: 'median' }] }, RECIPE],
    [
      'two summarize steps',
      { recipe: [summarizeStep, { ...summarizeStep, id: 'step-3' }] },
      ONE_SUMMARY,
    ],
    ['a published field that is text', { published: 'chart' }, PUBLISHED],
    ['published columns of another word', { published: { columns: 'all' } }, PUBLISHED],
    ['published columns holding a number', { published: { columns: ['year', 1] } }, PUBLISHED],
    [
      'Get the data columns that are not a list',
      { published: { columns: 'chart', getTheData: 'year' } },
      PUBLISHED,
    ],
    ['published columns the chart reads', { published: { columns: 'chart' } }, null],
    [
      'published columns listed with Get the data',
      { published: { columns: ['year', 'revenue'], getTheData: ['year'] } },
      null,
    ],
    ['a one-step filter recipe', { recipe: [filterStep] }, null],
    ['a filter then a summary', { recipe: [filterStep, summarizeStep] }, null],
    ['a custom chart type', { chartType: 'custom' }, null],
  ])('refuses or reads %s', (_name, fields, message) => {
    expect(refusalOf(withFields(fields))).toBe(message);
  });
});

it('re-derives an inherited name stored as chartType', () => {
  const saved = withFields({ chartType: 'toString' });
  expect(parseEnvelope(saved)).toEqual({ ...saved, chartType: 'line' });
});

const deriveStep = {
  id: 'derive',
  owner: 'data',
  kind: 'derive',
  transform: { calculate: { op: '+', field: 'revenue', value: 1 }, as: 'adjusted' },
};

it.each([
  ['a filter after a derive', [deriveStep, filterStep]],
  ['a source-column sort after a derive', [deriveStep, sortStep]],
])('refuses %s in a saved recipe', (_name, recipe) => {
  expect(() => parseEnvelope(withFields({ recipe }))).toThrowError(
    new ProjectFormatError('Derived steps come last in the recipe.'),
  );
});

it('reads a saved sort on an earlier derive output', () => {
  const onOutput = { ...sortStep, by: [{ column: 'adjusted', direction: 'ascending' }] };
  const saved = withFields({ recipe: [filterStep, deriveStep, onOutput] });
  expect(parseEnvelope(saved)).toEqual(saved);
});

it('refuses deriving from a hidden column in a saved project', () => {
  const project = newProject({
    type: 'table',
    columns: [{ key: 'Salary' }],
    data: [{ Salary: 120 }, { Salary: 180 }],
  });
  const saved = {
    ...project,
    columns: { Salary: { hidden: true } },
    recipe: [
      {
        id: 'copy',
        owner: 'data',
        kind: 'derive',
        transform: { calculate: { op: '+', field: 'Salary', value: 0 }, as: 'Copy' },
      },
    ],
  };
  expect(() => parseProject(JSON.stringify(saved))).toThrowError(ProjectFormatError);
  expect(() => parseProject(JSON.stringify(saved))).toThrowError(
    new ProjectFormatError('Salary is hidden. Show it before deriving from it.'),
  );
});

it('allows deriving from a visible column beside an unread hidden column', () => {
  const project = newProject({
    type: 'table',
    columns: [{ key: 'Salary' }, { key: 'Rate' }],
    data: [
      { Salary: 120, Rate: 2 },
      { Salary: 180, Rate: 3 },
    ],
  });
  const saved = prepareProject({ ...project, columns: { Salary: { hidden: true } } }, [
    {
      id: 'copy',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'Rate', value: 0 }, as: 'Copy' },
    },
  ]);
  expect(parseProject(JSON.stringify(saved)).spec.data).toEqual([
    { Rate: 2, Copy: 2 },
    { Rate: 3, Copy: 3 },
  ]);
});
