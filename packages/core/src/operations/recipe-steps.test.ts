import { describe, expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject, type StudioProject } from '../project';
import { moveRefusal } from '../recipe/order';
import type { RecipeStep } from '../recipe/types';
import { withSortStep } from './recipe-steps';

/** The recipe list operations: sort, remove and move, with the labels undo shows. */

const MANAGED = 'This step is managed in Columns.';

const northOnly = {
  id: 'north',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'North' }],
} satisfies RecipeStep;

const year2024 = {
  id: 'year-2024',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'year', op: 'equals', value: '2024' }],
} satisfies RecipeStep;

const NORTH_LABEL = 'Filtered: region = North';

const YEAR_LABEL = 'Filtered: year = 2024';

/** Three rows r1 to r3 of region, year and value, prepared as a table with no steps. */
function plainTable(): StudioProject {
  return tableProject(
    importDelimited(
      dataTable([
        { region: 'North', year: '2024', value: '10' },
        { region: 'South', year: '2024', value: '20' },
        { region: 'North', year: '2025', value: '30' },
      ]).csv,
      counter('r'),
    ),
  );
}

/** The identity of each prepared row, in the order the chart plots them. */
function plotted(project: StudioProject): unknown[] {
  return project.spec.data.map((row) => row._rowId);
}

/** The kind and id of each recipe step, in order. */
function steps(project: StudioProject): string[] {
  return project.recipe.map((step) => `${step.kind}:${step.id}`);
}

/**
 * The Columns-owned stack sits after every other non-summary step and before the summary
 * (RFC 05): the recipe list never moves a step across it, and a new sort goes in front of it.
 */

const MANAGED_IN_COLUMNS = 'This step is managed in Columns.';

const year2024Managed = {
  ...northOnly,
  id: 'year-2024',
  conditions: [{ column: 'year', op: 'equals', value: '2024' }],
} satisfies RecipeStep;

const values = {
  id: 'values',
  owner: 'columns',
  kind: 'stack',
  columns: ['year', 'value'],
  key: 'measure',
  value: 'amount',
} satisfies RecipeStep;

const total = {
  id: 'total',
  owner: 'data',
  kind: 'summarize',
  groupby: ['measure'],
  field: 'amount',
  op: 'sum',
} satisfies RecipeStep;

const recipe: RecipeStep[] = [northOnly, year2024Managed, values, total];

/** Three rows of region, year and value, holding `recipe` without preparing it. */
function managedProject(): StudioProject {
  const table = tableProject(
    importDelimited(
      dataTable([
        { region: 'North', year: '2024', value: '10' },
        { region: 'South', year: '2024', value: '20' },
      ]).csv,
      counter('r'),
    ),
  );
  return { ...table, recipe };
}

describe('recipe.removeStep', () => {
  it('drops the step, names it in the label and prepares the rows again', () => {
    const table = plainTable();
    const filtered = prepareProject(table, [northOnly, year2024]);
    expect(plotted(filtered)).toEqual(['r1']);

    const result = applyOk(filtered, 'recipe.removeStep', { id: 'north' });
    expect(result.label).toBe(`Remove the step “${NORTH_LABEL}”`);
    expect(steps(result.project)).toEqual(['filter:year-2024']);
    expect(plotted(result.project)).toEqual(['r1', 'r2']);
  });

  it('refuses a step managed in Columns with its sentence and leaves the recipe alone', () => {
    const stack = {
      id: 'values',
      owner: 'columns',
      kind: 'stack',
      columns: ['year', 'value'],
      key: 'measure',
      value: 'amount',
    } satisfies RecipeStep;
    const managed: StudioProject = { ...plainTable(), recipe: [northOnly, stack] };
    expect(run(managed, 'recipe.removeStep', { id: 'values' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: MANAGED,
    });
  });
});

describe('recipe.moveStep', () => {
  const filtered = prepareProject(plainTable(), [northOnly, year2024]);

  it('moves a step up to the index it is given, named in the label', () => {
    const result = applyOk(filtered, 'recipe.moveStep', { id: 'year-2024', to: 0 });
    expect(result.label).toBe(`Move “${YEAR_LABEL}” up`);
    expect(steps(result.project)).toEqual(['filter:year-2024', 'filter:north']);
    expect(plotted(result.project)).toEqual(plotted(filtered));
  });

  it('moves a step down', () => {
    const result = applyOk(filtered, 'recipe.moveStep', { id: 'north', to: 1 });
    expect(result.label).toBe(`Move “${NORTH_LABEL}” down`);
    expect(steps(result.project)).toEqual(['filter:year-2024', 'filter:north']);
  });

  it('refuses an index past the end of the recipe', () => {
    expect(run(filtered, 'recipe.moveStep', { id: 'north', to: 2 })).toMatchObject({
      ok: false,
      reason: 'refused',
    });
  });

  it('refuses to move a step managed in Columns', () => {
    const stack = {
      id: 'values',
      owner: 'columns',
      kind: 'stack',
      columns: ['year', 'value'],
      key: 'measure',
      value: 'amount',
    } satisfies RecipeStep;
    const managed: StudioProject = { ...plainTable(), recipe: [northOnly, stack] };
    expect(run(managed, 'recipe.moveStep', { id: 'values', to: 0 })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: MANAGED,
    });
  });
});

describe('recipe.setSort', () => {
  it('adds a sort step that orders the prepared rows, with the direction in the label', () => {
    const result = applyOk(plainTable(), 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    });
    expect(result.label).toBe('Sort by value, largest first');
    expect(result.project.recipe).toMatchObject([
      { kind: 'sort', owner: 'data', by: [{ column: 'value', direction: 'descending' }] },
    ]);
    expect(plotted(result.project)).toEqual(['r3', 'r2', 'r1']);
  });

  it('labels a smallest-first sort', () => {
    const result = applyOk(plainTable(), 'recipe.setSort', {
      by: [{ column: 'value', direction: 'ascending' }],
    });
    expect(result.label).toBe('Sort by value, smallest first');
  });

  it('replaces the first sort with a second and keeps the other steps', () => {
    const filtered = prepareProject(plainTable(), [northOnly]);
    const first = applyOk(filtered, 'recipe.setSort', {
      by: [{ column: 'region', direction: 'ascending' }],
    }).project;
    const second = applyOk(first, 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    }).project;

    expect(second.recipe.map((step) => step.kind)).toEqual(['filter', 'sort']);
    expect(second.recipe[1]).toMatchObject({
      by: [{ column: 'value', direction: 'descending' }],
    });
    expect(plotted(second)).toEqual(['r3', 'r1']);
  });

  it('removes the sort when given no keys, labelled "Remove the sort"', () => {
    const sorted = applyOk(plainTable(), 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    }).project;
    const result = applyOk(sorted, 'recipe.setSort', { by: [] });
    expect(result.label).toBe('Remove the sort');
    expect(result.project.recipe).toEqual([]);
    expect(plotted(result.project)).toEqual(['r1', 'r2', 'r3']);
  });

  it('refuses a column the source does not have', () => {
    expect(
      run(plainTable(), 'recipe.setSort', { by: [{ column: 'missing', direction: 'ascending' }] }),
    ).toMatchObject({ ok: false, reason: 'refused' });
  });
});

describe('recipe.moveStep with a stack managed in Columns', () => {
  it('refuses to put a data step after the stack', () => {
    expect(run(managedProject(), 'recipe.moveStep', { id: 'year-2024', to: 2 })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: MANAGED_IN_COLUMNS,
    });
  });

  it('refuses to put the summary before the stack', () => {
    expect(run(managedProject(), 'recipe.moveStep', { id: 'total', to: 2 })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: MANAGED_IN_COLUMNS,
    });
  });

  it('allows a move that keeps every step on its side of the stack', () => {
    expect(moveRefusal(recipe, 'year-2024', 0)).toBeUndefined();
    expect(moveRefusal(recipe, 'year-2024', 1)).toBeUndefined();
  });

  it('allows any move when no stack is managed in Columns', () => {
    expect(moveRefusal([northOnly, total], 'total', 0)).toBeUndefined();
  });
});

describe('a new sort with a stack managed in Columns', () => {
  const by = [{ column: 'amount', direction: 'descending' as const }];

  it('goes before the stack and after the other data steps', () => {
    const ids = withSortStep(recipe, by, () => 'sort').map((step) => step.id);
    expect(ids).toEqual(['north', 'year-2024', 'sort', 'values', 'total']);
  });

  it('goes last when nothing is managed in Columns', () => {
    const ids = withSortStep([northOnly], by, () => 'sort').map((step) => step.id);
    expect(ids).toEqual(['north', 'sort']);
  });
});

describe('sorting from the column menu once a summary exists', () => {
  const summary = {
    id: 'total',
    owner: 'data',
    kind: 'summarize',
    groupby: ['region'],
    field: 'value',
    op: 'sum',
  } satisfies RecipeStep;

  it('puts the new sort before the summary so it can sort by a column the summary drops', () => {
    const table = tableProject(
      importDelimited(
        dataTable([
          { region: 'North', year: '2025', value: '10' },
          { region: 'South', year: '2024', value: '5' },
          { region: 'North', year: '2024', value: '7' },
        ]).csv,
        counter('r'),
      ),
    );
    const summarized = prepareProject(table, [summary]);
    const result = run(summarized, 'recipe.setSort', {
      by: [{ column: 'year', direction: 'ascending' }],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe.map(({ id, kind }) => [id, kind])).toEqual([
      ['phase-3-id', 'sort'],
      ['total', 'summarize'],
    ]);
    expect(result.project.spec.data.map(({ region, value }) => [region, value])).toEqual([
      ['South', 5],
      ['North', 17],
    ]);
  });

  it('puts the sort after the summary when it sorts the summarized measure', () => {
    const table = tableProject(
      importDelimited(
        dataTable([
          { region: 'West', value: '5' },
          { region: 'West', value: '5' },
          { region: 'East', value: '8' },
        ]).csv,
        counter('r'),
      ),
    );
    const summarized = prepareProject(table, [summary]);
    const result = run(summarized, 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe.map(({ id, kind }) => [id, kind])).toEqual([
      ['total', 'summarize'],
      ['phase-3-id', 'sort'],
    ]);
    expect(result.project.spec.data.map(({ region, value }) => [region, value])).toEqual([
      ['West', 10],
      ['East', 8],
    ]);
  });
});
