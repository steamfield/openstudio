import { describe, expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import type { OperationName } from './types';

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
    importDelimited('region,year,value\nNorth,2024,10\nSouth,2024,20\nNorth,2025,30', counter('r')),
  );
}

/** The project after an operation, failing with the operation's own sentence when it is refused. */
function applied(project: StudioProject, name: OperationName, input: unknown) {
  const result = run(project, name, input);
  if (!result.ok) throw new Error(`${name} was refused: ${result.message}`);
  return result;
}

/** The identity of each prepared row, in the order the chart plots them. */
function plotted(project: StudioProject): unknown[] {
  return project.spec.data.map((row) => row._rowId);
}

/** The kind and id of each recipe step, in order. */
function steps(project: StudioProject): string[] {
  return project.recipe.map((step) => `${step.kind}:${step.id}`);
}

describe('recipe.removeStep', () => {
  it('drops the step, names it in the label and prepares the rows again', () => {
    const table = plainTable();
    const filtered = prepareProject(table, [northOnly, year2024]);
    expect(plotted(filtered)).toEqual(['r1']);

    const result = applied(filtered, 'recipe.removeStep', { id: 'north' });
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
    const result = applied(filtered, 'recipe.moveStep', { id: 'year-2024', to: 0 });
    expect(result.label).toBe(`Move “${YEAR_LABEL}” up`);
    expect(steps(result.project)).toEqual(['filter:year-2024', 'filter:north']);
    expect(plotted(result.project)).toEqual(plotted(filtered));
  });

  it('moves a step down', () => {
    const result = applied(filtered, 'recipe.moveStep', { id: 'north', to: 1 });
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
    const result = applied(plainTable(), 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    });
    expect(result.label).toBe('Sort by value, largest first');
    expect(result.project.recipe).toMatchObject([
      { kind: 'sort', owner: 'data', by: [{ column: 'value', direction: 'descending' }] },
    ]);
    expect(plotted(result.project)).toEqual(['r3', 'r2', 'r1']);
  });

  it('labels a smallest-first sort', () => {
    const result = applied(plainTable(), 'recipe.setSort', {
      by: [{ column: 'value', direction: 'ascending' }],
    });
    expect(result.label).toBe('Sort by value, smallest first');
  });

  it('replaces the first sort with a second and keeps the other steps', () => {
    const filtered = prepareProject(plainTable(), [northOnly]);
    const first = applied(filtered, 'recipe.setSort', {
      by: [{ column: 'region', direction: 'ascending' }],
    }).project;
    const second = applied(first, 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    }).project;

    expect(second.recipe.map((step) => step.kind)).toEqual(['filter', 'sort']);
    expect(second.recipe[1]).toMatchObject({
      by: [{ column: 'value', direction: 'descending' }],
    });
    expect(plotted(second)).toEqual(['r3', 'r1']);
  });

  it('removes the sort when given no keys, labelled "Remove the sort"', () => {
    const sorted = applied(plainTable(), 'recipe.setSort', {
      by: [{ column: 'value', direction: 'descending' }],
    }).project;
    const result = applied(sorted, 'recipe.setSort', { by: [] });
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
