import { describe, expect, it } from 'vitest';
import type { Preparation } from '../core/project';
import { dataStepsView, withDataSteps } from '../core/recipe/data-steps';
import { stepsFromPreparation } from '../core/recipe/legacy';
import type { RecipeStep } from '../core/recipe/types';

/** The Data step reads and writes its own recipe steps without disturbing the rest. */

const filter: RecipeStep = {
  id: 'f1',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
};
const summary: RecipeStep = {
  id: 's1',
  owner: 'data',
  kind: 'summarize',
  groupby: ['year'],
  field: 'value',
  op: 'sum',
};
const columnsFilter: RecipeStep = {
  id: 'c1',
  owner: 'columns',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'West' }],
};
const columnsSummary: RecipeStep = { ...summary, id: 'c2', owner: 'columns' };

function ids(): () => string {
  let next = 0;
  return () => `new-${++next}`;
}

describe('dataStepsView', () => {
  it('reads an empty recipe as an empty preparation', () => {
    expect(dataStepsView([])).toEqual({});
  });

  it('reads the Data filter and summary', () => {
    expect(dataStepsView([filter, summary])).toEqual({
      filter: { field: 'company', value: 'Amazon' },
      summary: { groupby: ['year'], field: 'value', op: 'sum' },
    });
  });

  it('ignores steps managed in Columns', () => {
    expect(dataStepsView([columnsFilter, filter, columnsSummary])).toEqual({
      filter: { field: 'company', value: 'Amazon' },
    });
  });

  it('reads what stepsFromPreparation wrote', () => {
    const preparation: Preparation = {
      filter: { field: 'place', value: 'Ohio' },
      summary: { groupby: ['year'], field: 'jobs', op: 'count' },
    };
    expect(dataStepsView(stepsFromPreparation(preparation))).toEqual(preparation);
  });
});

describe('withDataSteps', () => {
  it('edits existing Data steps in place and keeps their ids', () => {
    const next = withDataSteps(
      [filter, summary],
      {
        filter: { field: 'company', value: 'Apple' },
        summary: { groupby: ['year', 'place'], field: 'value', op: 'mean' },
      },
      ids(),
    );
    expect(next.map((step) => step.id)).toEqual(['f1', 's1']);
    expect(dataStepsView(next)).toEqual({
      filter: { field: 'company', value: 'Apple' },
      summary: { groupby: ['year', 'place'], field: 'value', op: 'mean' },
    });
  });

  it('keeps steps managed in Columns and their order', () => {
    const next = withDataSteps(
      [filter, columnsFilter, summary],
      {
        filter: { field: 'company', value: 'Apple' },
        summary: { groupby: ['year'], field: 'value', op: 'sum' },
      },
      ids(),
    );
    expect(next.map((step) => step.id)).toEqual(['f1', 'c1', 's1']);
    expect(next[1]).toEqual(columnsFilter);
  });

  it('adds new steps with ids from newId, the filter before the summary', () => {
    const next = withDataSteps(
      [columnsFilter],
      {
        filter: { field: 'company', value: 'Apple' },
        summary: { groupby: ['year'], field: 'value', op: 'sum' },
      },
      ids(),
    );
    expect(next.map((step) => [step.id, step.owner, step.kind])).toEqual([
      ['new-1', 'data', 'filter'],
      ['new-2', 'data', 'summarize'],
      ['c1', 'columns', 'filter'],
    ]);
  });

  it('adds a summary right after the existing Data filter', () => {
    const next = withDataSteps(
      [filter, columnsFilter],
      {
        filter: { field: 'company', value: 'Amazon' },
        summary: { groupby: ['year'], field: 'value', op: 'sum' },
      },
      ids(),
    );
    expect(next.map((step) => step.id)).toEqual(['f1', 'new-1', 'c1']);
  });

  it('removes the Data steps a preparation leaves out', () => {
    expect(withDataSteps([filter, columnsFilter, summary], {}, ids())).toEqual([columnsFilter]);
  });

  it('refuses a Data summary when Columns already summarizes', () => {
    expect(() =>
      withDataSteps(
        [columnsSummary],
        { summary: { groupby: ['year'], field: 'value', op: 'sum' } },
        ids(),
      ),
    ).toThrow('A recipe holds one summary step.');
  });
});
