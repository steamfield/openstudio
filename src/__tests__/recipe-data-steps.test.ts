import { describe, expect, it } from 'vitest';
import { newProject, type Preparation, prepareProject } from '../core/project';
import { dataFilterRows, dataStepsView, withDataSteps } from '../core/recipe/data-steps';
import { stepsFromPreparation } from '../core/recipe/legacy';
import type { RecipeStep } from '../core/recipe/types';
import { filterFieldOptions, withSummaryOp } from '../steps/data/preparation';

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
  it('keeps unchanged migrated steps byte for byte when applying their preparation', () => {
    const migrated = stepsFromPreparation(dataStepsView([filter, summary]));
    const applied = withDataSteps(migrated, dataStepsView(migrated), ids());
    expect(JSON.stringify(applied)).toBe(JSON.stringify(migrated));
    expect(applied[0]).toBe(migrated[0]);
    expect(applied[1]).toBe(migrated[1]);
  });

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

  it('clears every Data filter on restore and keeps the Columns steps in order', () => {
    const yearFilter: RecipeStep = {
      ...filter,
      id: 'year-filter',
      conditions: [{ column: 'year', op: 'equals', value: '2024' }],
    };
    const recipe = [columnsFilter, filter, yearFilter, columnsSummary];
    const edited = withDataSteps(recipe, { filter: { field: 'company', value: 'Apple' } }, ids());
    expect(edited[2]).toBe(yearFilter);
    expect(withDataSteps(edited, {}, ids(), 'restore')).toEqual([columnsFilter, columnsSummary]);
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

describe('dataFilterRows', () => {
  it('offers counts from a draft summary before the filter and keeps both step ids on apply', () => {
    const source = [
      { year: 2024, value: 10 },
      { year: 2024, value: 20 },
      { year: 2025, value: 30 },
    ];
    const recipe: RecipeStep[] = [
      summary,
      { ...filter, conditions: [{ column: 'value', op: 'equals', value: '30' }] },
    ];
    const project = prepareProject(
      newProject({ type: 'table', data: source, columns: [{ key: 'year' }, { key: 'value' }] }),
      recipe,
    );
    const draft = withSummaryOp(dataStepsView(recipe), 'count', ['value']);
    const choices = dataFilterRows(source, recipe, draft);
    expect(choices.map(({ _studioGroup, ...row }) => row)).toEqual([
      { year: 2024, 'Row count': 2 },
      { year: 2025, 'Row count': 1 },
    ]);
    const fields = filterFieldOptions(choices, project.spec.fields, draft.filter?.field);
    expect(fields.map(({ label }) => label)).toEqual(['year', 'Row count']);
    const edited = withDataSteps(
      recipe,
      { ...draft, filter: { field: 'Row count', value: '2' } },
      ids(),
    );
    expect(edited.map(({ id }) => id)).toEqual(['s1', 'f1']);
    expect(prepareProject(project, edited).spec.data).toEqual([choices[0]]);
  });
});
