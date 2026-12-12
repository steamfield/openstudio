import { describe, expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { newProject, type Preparation, prepareProject } from '../project';
import { dataFilterRows, dataStepsView, withDataSteps } from './data-steps';
import { stepsFromPreparation } from './legacy';
import type { RecipeStep } from './types';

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

describe('filters the Data step does not manage', () => {
  const greater: RecipeStep = {
    id: 'g1',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'year', op: 'gt', value: '2019' }],
  };
  const oneOf: RecipeStep = {
    id: 'o1',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'company', op: 'oneOf', values: ['Apple', 'Meta'] }],
  };
  const anyOfTwo: RecipeStep = {
    id: 'a1',
    owner: 'data',
    kind: 'filter',
    match: 'any',
    conditions: [
      { column: 'company', op: 'equals', value: 'Amazon' },
      { column: 'year', op: 'equals', value: '2024' },
    ],
  };
  const stack: RecipeStep = {
    id: 'k1',
    owner: 'data',
    kind: 'stack',
    columns: ['Apple', 'Meta'],
    key: 'company',
    value: 'revenue',
  };

  it('does not show a single greater-than or one-of filter as the equality filter, and skips it to the one that is', () => {
    expect(dataStepsView([greater])).toEqual({});
    expect(dataStepsView([oneOf])).toEqual({});
    expect(dataStepsView([anyOfTwo])).toEqual({});
    expect(dataStepsView([greater, oneOf, filter, summary])).toEqual({
      filter: { field: 'company', value: 'Amazon' },
      summary: { groupby: ['year'], field: 'value', op: 'sum' },
    });
  });

  it('adds an equality filter beside a greater-than filter instead of replacing it', () => {
    const next = withDataSteps([greater], { filter: { field: 'company', value: 'Apple' } }, ids());
    expect(next).toHaveLength(2);
    expect(next).toContainEqual(greater);
    expect(next).toContainEqual({
      id: 'new-1',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'company', op: 'equals', value: 'Apple' }],
    });
  });

  it('keeps a one-of filter when the Data step clears its own filter', () => {
    expect(withDataSteps([oneOf, filter], {}, ids())).toEqual([oneOf]);
  });

  it('sets a summary after the last step before it, not at the start', () => {
    const preparation = { summary: { groupby: ['company'], field: 'revenue', op: 'sum' as const } };
    const next = withDataSteps([stack], preparation, ids());
    expect(next.map((step) => [step.id, step.kind])).toEqual([
      ['k1', 'stack'],
      ['new-1', 'summarize'],
    ]);
    const behindFilter = withDataSteps([greater, stack], preparation, ids());
    expect(behindFilter.map((step) => step.id)).toEqual(['g1', 'k1', 'new-1']);
  });
});

describe('dataFilterRows', () => {
  it('offers counts from a draft summary before the filter and keeps both step ids on apply', () => {
    // Pasting these cells would change their types or values.
    const source = [
      { year: 2024, value: 10 },
      { year: 2024, value: 20 },
      { year: 2025, value: 30 },
    ];
    const recipe: RecipeStep[] = [
      summary,
      { ...filter, conditions: [{ column: 'value', op: 'equals', value: '30' }] },
    ];
    const project = prepareProject(newProject(tableSpec(source)), recipe);
    const draft: Preparation = {
      ...dataStepsView(recipe),
      summary: { op: 'count', groupby: ['year'], field: '' },
    };
    const choices = dataFilterRows(source, recipe, draft);
    expect(choices.map(({ _studioGroup, ...row }) => row)).toEqual([
      { year: 2024, 'Row count': 2 },
      { year: 2025, 'Row count': 1 },
    ]);
    const edited = withDataSteps(
      recipe,
      { ...draft, filter: { field: 'Row count', value: '2' } },
      ids(),
    );
    expect(edited.map(({ id }) => id)).toEqual(['s1', 'f1']);
    expect(prepareProject(project, edited).spec.data).toEqual([choices[0]]);
  });
});

describe('Data summary periods', () => {
  const step: RecipeStep = {
    ...summary,
    groupby: ['Date', 'Reported'],
    period: { field: 'Date', unit: 'quarter' },
  };

  it('carries the period through the displayed draft', () => {
    expect(dataStepsView([step])).toEqual({
      summary: {
        groupby: ['Date', 'Reported'],
        field: 'value',
        op: 'sum',
        period: { field: 'Date', unit: 'quarter' },
      },
    });
  });

  it.each([
    undefined,
    { field: 'Date', unit: 'quarter' as const },
    { field: 'Date', unit: 'month' as const },
    { field: 'Reported', unit: 'quarter' as const },
  ])('applies a period change to %j without changing the id', (period) => {
    const draft = {
      groupby: ['Date', 'Reported'],
      field: 'value',
      op: 'sum' as const,
      ...(period && { period }),
    };
    expect(withDataSteps([step], { summary: draft }, ids())).toEqual([
      { id: 's1', owner: 'data', kind: 'summarize', ...draft },
    ]);
  });

  it('inserts a new period summary', () => {
    const draft = {
      groupby: ['Date'],
      field: 'value',
      op: 'sum' as const,
      period: { field: 'Date', unit: 'year' as const },
    };
    expect(withDataSteps([], { summary: draft }, ids())).toEqual([
      { id: 'new-1', owner: 'data', kind: 'summarize', ...draft },
    ]);
  });
});
