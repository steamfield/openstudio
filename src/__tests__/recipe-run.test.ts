import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { newProject, prepareProject } from '../core/project';
import { filterPredicate } from '../core/recipe/filter';
import { stepsFromPreparation } from '../core/recipe/legacy';
import { runRecipe } from '../core/recipe/run';
import { summarizeTransform } from '../core/recipe/summarize';
import type { RecipeStep, SummaryOp } from '../core/recipe/types';
import { revenueSpec } from '../samples/patterns';

/** The recipe runner gives exactly the rows version 1's preparation gave. */

const source: readonly DataRow[] = Object.freeze([
  Object.freeze({ _rowId: 'r1', place: 'A', year: 2024, value: 10 }),
  Object.freeze({ _rowId: 'r2', place: 'A', year: 2025, value: 20 }),
  Object.freeze({ _rowId: 'r3', place: 'B', year: 2024, value: 30 }),
  Object.freeze({ _rowId: 'r4', place: 'B', year: 2025, value: 50 }),
]);

function filterStep(column: string, value: string): RecipeStep {
  return {
    id: 'v1-filter',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column, op: 'equals', value }],
  };
}

function summaryStep(op: SummaryOp, field = 'value'): RecipeStep {
  return { id: 'v1-summary', owner: 'data', kind: 'summarize', groupby: ['place'], field, op };
}

/** The identity version 1 gives a summary row: its transform and its group's typed values. */
function groupIdentity(op: SummaryOp, as: string, place: string): string {
  const transform = { aggregate: [{ field: 'value', op, as }], groupby: ['place'] };
  return JSON.stringify([transform, [['string', place]]]);
}

describe('recipe: running steps', () => {
  it('returns the source rows when there are no steps', () => {
    expect(runRecipe([...source], [])).toEqual(source);
  });

  it('keeps the rows whose value, as text, equals the filter, so the number 2024 matches "2024"', () => {
    expect(runRecipe([...source], [filterStep('year', '2024')])).toEqual([source[0], source[2]]);
  });

  it('summarizes with the identity field version 1 wrote', () => {
    expect(runRecipe([...source], [summaryStep('mean')])).toEqual([
      { place: 'A', value: 15, _studioGroup: groupIdentity('mean', 'value', 'A') },
      { place: 'B', value: 40, _studioGroup: groupIdentity('mean', 'value', 'B') },
    ]);
  });

  it('names a count "Row count"', () => {
    expect(runRecipe([...source], [summaryStep('count')])).toEqual([
      { place: 'A', 'Row count': 2, _studioGroup: groupIdentity('count', 'Row count', 'A') },
      { place: 'B', 'Row count': 2, _studioGroup: groupIdentity('count', 'Row count', 'B') },
    ]);
  });

  it('prefixes the count and identity fields when the source already uses their names', () => {
    const clashing = source.map((row) => ({ ...row, _studioGroup: 'x', 'Row count': 1 }));
    expect(runRecipe(clashing, [summaryStep('count')])).toEqual([
      { place: 'A', '_Row count': 2, __studioGroup: groupIdentity('count', '_Row count', 'A') },
      { place: 'B', '_Row count': 2, __studioGroup: groupIdentity('count', '_Row count', 'B') },
    ]);
  });

  it('filters before it summarizes, in step order', () => {
    expect(runRecipe([...source], [filterStep('year', '2025'), summaryStep('sum')])).toEqual([
      { place: 'A', value: 20, _studioGroup: groupIdentity('sum', 'value', 'A') },
      { place: 'B', value: 50, _studioGroup: groupIdentity('sum', 'value', 'B') },
    ]);
  });
});

describe('recipe: filter and summarize steps', () => {
  it('compares String(value ?? "") to the condition text', () => {
    const keeps2024 = filterPredicate({
      id: 'f',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'year', op: 'equals', value: '2024' }],
    });
    expect(keeps2024({ year: 2024 })).toBe(true);
    expect(keeps2024({ year: '2024' })).toBe(true);
    expect(keeps2024({ year: 2025 })).toBe(false);
    const keepsEmpty = filterPredicate({
      id: 'f',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'note', op: 'equals', value: '' }],
    });
    expect(keepsEmpty({ note: null })).toBe(true);
    expect(keepsEmpty({})).toBe(true);
    expect(keepsEmpty({ note: 'x' })).toBe(false);
  });

  it('gives the aggregate transform and output field a summary writes', () => {
    const step = { id: 's', owner: 'data', kind: 'summarize' } as const;
    expect(
      summarizeTransform({ ...step, groupby: ['place'], field: 'value', op: 'max' }, [...source]),
    ).toEqual({
      transform: { aggregate: [{ field: 'value', op: 'max', as: 'value' }], groupby: ['place'] },
      outputField: 'value',
    });
    expect(
      summarizeTransform({ ...step, groupby: ['place'], field: 'value', op: 'count' }, [...source]),
    ).toEqual({
      transform: {
        aggregate: [{ field: 'value', op: 'count', as: 'Row count' }],
        groupby: ['place'],
      },
      outputField: 'Row count',
    });
  });

  it('refuses a filter on a field the source does not have, with the version 1 message', () => {
    expect(() =>
      prepareProject(
        newProject(revenueSpec),
        stepsFromPreparation({ filter: { field: 'missing', value: 'x' } }),
      ),
    ).toThrow('The filter field is missing from the source.');
  });
});
