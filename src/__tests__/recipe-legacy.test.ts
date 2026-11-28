import { describe, expect, it } from 'vitest';
import type { Preparation } from '../core/project';
import { preparationFromSteps, stepsFromPreparation } from '../core/recipe/legacy';
import type { RecipeStep } from '../core/recipe/types';

/** Version 1's preparation as recipe steps and back. */

const filter: RecipeStep = {
  id: 'v1-filter',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
};
const summary: RecipeStep = {
  id: 'v1-summary',
  owner: 'data',
  kind: 'summarize',
  groupby: ['place', 'year'],
  field: 'value',
  op: 'mean',
};

describe('recipe: version 1 preparation', () => {
  it('turns an empty preparation into no steps', () => {
    expect(stepsFromPreparation({})).toEqual([]);
    expect(preparationFromSteps([])).toEqual({});
  });

  it.each<[string, Preparation, RecipeStep[]]>([
    ['a filter', { filter: { field: 'company', value: 'Amazon' } }, [filter]],
    [
      'a summary',
      { summary: { groupby: ['place', 'year'], field: 'value', op: 'mean' } },
      [summary],
    ],
    [
      'a filter and a summary, filter first',
      {
        summary: { groupby: ['place', 'year'], field: 'value', op: 'mean' },
        filter: { field: 'company', value: 'Amazon' },
      },
      [filter, summary],
    ],
  ])('maps %s to steps and back', (_name, preparation, steps) => {
    expect(stepsFromPreparation(preparation)).toEqual(steps);
    expect(preparationFromSteps(steps)).toEqual(preparation);
  });

  it('copies the grouping list rather than sharing it', () => {
    const preparation: Preparation = { summary: { groupby: ['place'], field: 'value', op: 'sum' } };
    const [step] = stepsFromPreparation(preparation);
    expect(step.kind === 'summarize' && step.groupby).not.toBe(preparation.summary?.groupby);
  });

  it.each<[string, RecipeStep[], string]>([
    [
      'two filters',
      [filter, { ...filter, id: 'f2' }],
      'A version 1 project holds one filter step.',
    ],
    [
      'two summaries',
      [summary, { ...summary, id: 's2' }],
      'A version 1 project holds one summary step.',
    ],
    [
      'a summary before a filter',
      [summary, filter],
      'A version 1 project filters its rows before it summarizes them.',
    ],
    [
      'a filter with two conditions',
      [
        {
          ...filter,
          kind: 'filter',
          match: 'all',
          conditions: [
            { column: 'company', op: 'equals', value: 'Amazon' },
            { column: 'year', op: 'equals', value: '2024' },
          ],
        },
      ],
      'A version 1 filter has exactly one equality condition.',
    ],
    [
      'a condition that is not equality',
      [
        {
          ...filter,
          kind: 'filter',
          match: 'all',
          conditions: [{ column: 'company', op: 'contains' as 'equals', value: 'Am' }],
        },
      ],
      'A version 1 filter has exactly one equality condition.',
    ],
    [
      'a step managed in Columns',
      [{ ...summary, owner: 'columns' }],
      'A version 1 project has no steps managed in Columns.',
    ],
  ])('refuses %s, which version 1 cannot express', (_name, steps, message) => {
    expect(() => preparationFromSteps(steps)).toThrow(message);
  });
});
