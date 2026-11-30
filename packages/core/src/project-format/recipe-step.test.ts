import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject, parseProject, prepareProject, serializeProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { parseEnvelope } from './parse';

/** Which saved recipe steps a version 2 file may hold, for every step kind RFC 04 adds. */

const RECIPE = `The project's "recipe" field must be a list of recipe steps.`;

const everyOperator = {
  id: 'f',
  owner: 'data',
  kind: 'filter',
  match: 'any',
  conditions: [
    { column: 'company', op: 'equals', value: 'Apple' },
    { column: 'company', op: 'notEquals', value: 'Meta' },
    { column: 'revenue', op: 'gt', value: '10' },
    { column: 'revenue', op: 'gte', value: '10.5' },
    { column: 'year', op: 'lt', value: '2020' },
    { column: 'year', op: 'lte', value: '2020-03' },
    { column: 'company', op: 'oneOf', values: ['Apple', 'Meta'] },
    { column: 'company', op: 'isEmpty' },
    { column: 'company', op: 'isNotEmpty' },
  ],
};
const sortStep = {
  id: 's',
  owner: 'data',
  kind: 'sort',
  by: [
    { column: 'revenue', direction: 'descending' },
    { column: 'company', direction: 'ascending' },
  ],
};
const stackStep = {
  id: 'k',
  owner: 'columns',
  kind: 'stack',
  columns: ['Apple', 'Meta'],
  key: 'company',
  value: 'revenue',
};

/** A version 2 file as this build saves it, read back as JSON, with `recipe` in place. */
function savedWith(recipe: unknown[]): Record<string, unknown> {
  return { ...JSON.parse(serializeProject(newProject(revenueSpec))), recipe };
}

/** The message `parseEnvelope` throws for a file holding `step`, or null when it reads it. */
function refusalOf(step: unknown): string | null {
  try {
    parseEnvelope(savedWith([step]));
    return null;
  } catch (error) {
    if (error instanceof Error) return error.message;
    throw error;
  }
}

describe('project format: recipe steps', () => {
  it.each<[string, unknown]>([
    ['a filter with every operator, matching any', everyOperator],
    ['a sort on two columns', sortStep],
    ['a stack owned by Columns', stackStep],
  ])('reads %s exactly as saved', (_name, step) => {
    expect(parseEnvelope(savedWith([step])).recipe).toEqual([step]);
  });

  it.each<[string, unknown]>([
    [
      'a one-of condition with a single text value',
      { ...everyOperator, conditions: [{ column: 'company', op: 'oneOf', values: 'Apple' }] },
    ],
    [
      'a greater-than condition with no value',
      { ...everyOperator, conditions: [{ column: 'revenue', op: 'gt' }] },
    ],
    [
      'a greater-than condition with a numeric value',
      { ...everyOperator, conditions: [{ column: 'revenue', op: 'gt', value: 10 }] },
    ],
    ['a sort with no keys', { ...sortStep, by: [] }],
    [
      'a sort with an unknown direction',
      { ...sortStep, by: [{ column: 'year', direction: 'up' }] },
    ],
    ['a sort key without a column', { ...sortStep, by: [{ direction: 'ascending' }] }],
    ['a stack of one column', { ...stackStep, columns: ['Apple'] }],
    ['a stack with an empty key name', { ...stackStep, key: '' }],
    ['a stack with no value name', { ...stackStep, value: undefined }],
  ])('refuses %s', (_name, step) => {
    expect(refusalOf(step)).toBe(RECIPE);
  });

  it('opens a file saved before RFC 04 with its single equality filter and the same rows', () => {
    const appleOnly: RecipeStep = {
      id: 'v1-filter',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'company', op: 'equals', value: 'Apple' }],
    };
    const saved = prepareProject(newProject(revenueSpec), [appleOnly]);
    const reopened = parseProject(serializeProject(saved));
    expect(reopened.recipe).toEqual([appleOnly]);
    expect(reopened.spec.data).toEqual(revenueSpec.data.filter((row) => row.company === 'Apple'));
  });
});
