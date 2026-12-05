import { describe, expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject, type StudioProject } from '../project';
import { moveRefusal } from '../recipe/order';
import type { RecipeStep } from '../recipe/types';
import { withSortStep } from './recipe-steps';

/**
 * The Columns-owned stack sits after every other non-summary step and before the summary
 * (RFC 05): the recipe list never moves a step across it, and a new sort goes in front of it.
 */

const MANAGED = 'This step is managed in Columns.';

const northOnly = {
  id: 'north',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'North' }],
} satisfies RecipeStep;

const year2024 = {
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

const recipe: RecipeStep[] = [northOnly, year2024, values, total];

/** Three rows of region, year and value, holding `recipe` without preparing it. */
function managedProject(): StudioProject {
  const table = tableProject(
    importDelimited('region,year,value\nNorth,2024,10\nSouth,2024,20', counter('r')),
  );
  return { ...table, recipe };
}

describe('recipe.moveStep with a stack managed in Columns', () => {
  it('refuses to put a data step after the stack', () => {
    expect(run(managedProject(), 'recipe.moveStep', { id: 'year-2024', to: 2 })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: MANAGED,
    });
  });

  it('refuses to put the summary before the stack', () => {
    expect(run(managedProject(), 'recipe.moveStep', { id: 'total', to: 2 })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: MANAGED,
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
      importDelimited('region,year,value\nNorth,2025,10\nSouth,2024,5\nNorth,2024,7', counter('r')),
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
      importDelimited('region,value\nWest,5\nWest,5\nEast,8', counter('r')),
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
