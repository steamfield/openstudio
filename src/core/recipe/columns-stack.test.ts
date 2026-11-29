import { describe, expect, it } from 'vitest';
import { withColumnsStack } from './columns-stack';
import type { RecipeStep } from './types';

/** Where the one Columns-owned stack goes: after every other non-summary step, before the summary. */

const westOnly: RecipeStep = {
  id: 'west',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
};
const byYear: RecipeStep = {
  id: 'by-year',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'year', direction: 'ascending' }],
};
const total: RecipeStep = {
  id: 'total',
  owner: 'data',
  kind: 'summarize',
  op: 'sum',
  field: 'revenue',
  groupby: ['company'],
};
const companies: RecipeStep = {
  id: 'columns-values',
  owner: 'columns',
  kind: 'stack',
  columns: ['Apple', 'Meta'],
  key: 'company',
  value: 'revenue',
};
const dataStack: RecipeStep = {
  id: 'data-stack',
  owner: 'data',
  kind: 'stack',
  columns: ['North', 'South'],
  key: 'region',
  value: 'amount',
};

/** `steps` frozen as a list, so an in-place edit throws. */
function frozen(...steps: RecipeStep[]): RecipeStep[] {
  return Object.freeze(steps) as RecipeStep[];
}

describe('withColumnsStack', () => {
  it('puts the stack in an empty recipe', () => {
    expect(withColumnsStack(frozen(), companies)).toEqual([companies]);
  });

  it('inserts after every other non-summary step and before the summary', () => {
    expect(withColumnsStack(frozen(westOnly, byYear, total), companies)).toEqual([
      westOnly,
      byYear,
      companies,
      total,
    ]);
  });

  it('goes last when the recipe has no summary', () => {
    expect(withColumnsStack(frozen(westOnly, byYear), companies)).toEqual([
      westOnly,
      byYear,
      companies,
    ]);
  });

  it('replaces the current stack where it is and keeps its id', () => {
    const next: RecipeStep = {
      ...companies,
      id: 'another-id',
      columns: ['Apple', 'Alphabet', 'Meta'],
    };
    expect(withColumnsStack(frozen(westOnly, companies, byYear, total), next)).toEqual([
      westOnly,
      { ...next, id: 'columns-values' },
      byYear,
      total,
    ]);
  });

  it('removes the Columns stack for null and keeps every other step in order', () => {
    expect(withColumnsStack(frozen(westOnly, companies, byYear, total), null)).toEqual([
      westOnly,
      byYear,
      total,
    ]);
  });

  it('leaves a stack owned by the Data step where it is', () => {
    expect(withColumnsStack(frozen(dataStack, total), companies)).toEqual([
      dataStack,
      companies,
      total,
    ]);
    expect(withColumnsStack(frozen(dataStack, total), null)).toEqual([dataStack, total]);
  });
});
