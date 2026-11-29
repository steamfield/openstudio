import { describe, expect, it } from 'vitest';
import { brokenFilterChart, counter, westOnly } from '../test/fixtures/broken-recipe';
import { expectEdit } from '../test/fixtures/operation-assertions';
import { importDelimited } from './document';
import { tableProject } from './new-chart';
import { parseProject, prepareProject, serializeProject } from './project';
import type { RecipeStep } from './recipe/types';

/**
 * Preparing a recipe with a broken step (one that reads a column the source no longer has, as a
 * replace leaves it): the chart keeps its last good rows through a prepare, a reload and a source
 * edit, while a new step on a missing column is still refused. Also each step kind's column check.
 */

const broken = brokenFilterChart();

/** `[year, value]` for each row, in order. */
function yearValues(rows: readonly Record<string, unknown>[]): unknown[][] {
  return rows.map(({ year, value }) => [year, value]);
}

describe('preparing with a broken step', () => {
  it('keeps the spec and its last good rows instead of refusing', () => {
    expect(yearValues(broken.spec.data)).toEqual([
      ['2024', 4],
      ['2025', 5],
    ]);
    expect(prepareProject(broken, broken.recipe)).toEqual(broken);
  });

  it('still refuses a new step that reads a missing column', () => {
    const eastToo: RecipeStep = {
      id: 'east',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Region', op: 'equals', value: 'East' }],
    };
    expect(() => prepareProject(broken, [...broken.recipe, eastToo])).toThrow(
      'The filter field is missing from the source.',
    );
  });

  it('prepares from the source again once the broken step is removed', () => {
    expect(yearValues(prepareProject(broken, []).spec.data)).toEqual([
      ['2024', 7],
      ['2025', 8],
      ['2026', 9],
    ]);
  });

  it('reopens a saved project with its last good rows and the broken step kept', () => {
    const reopened = parseProject(serializeProject(broken));
    expect(reopened.recipe).toEqual([westOnly]);
    expect(reopened.spec.data).toEqual(broken.spec.data);
  });

  it('records a cell edit while broken and leaves the chart rows as they were', () => {
    const [first, ...rest] = broken.source;
    if (!first) throw new Error('The fixture has no rows.');
    expectEdit(
      broken,
      { name: 'data.setCells', input: { start: { row: 0, column: 'value' }, cells: [['9']] } },
      { ...broken, source: [{ ...first, value: 9 }, ...rest] },
      'Edit value, row 1',
    );
  });
});

const table = tableProject(
  importDelimited('Region,year,value\nWest,2024,4\nEast,2024,6\nWest,2025,5', counter()),
);

describe('the recipe column check, by step kind', () => {
  const stack = {
    id: 'stack',
    owner: 'data',
    kind: 'stack',
    columns: ['year', 'value'],
    key: 'measure',
    value: 'amount',
  } satisfies RecipeStep;

  it.each<[string, RecipeStep[], string]>([
    [
      'a sort on a column the source lacks',
      [{ id: 'o', owner: 'data', kind: 'sort', by: [{ column: 'rank', direction: 'ascending' }] }],
      'The sort field is missing from the source.',
    ],
    [
      'a stack of a column the source lacks',
      [{ ...stack, columns: ['year', 'rank'] }],
      'The stacked columns are missing from the source.',
    ],
    [
      'a stack whose key is a column it keeps',
      [{ ...stack, key: 'Region' }],
      'Give every column a unique, nonempty heading.',
    ],
    [
      'a stack whose key and value are the same name',
      [{ ...stack, value: 'measure' }],
      'Give every column a unique, nonempty heading.',
    ],
    [
      'a filter after a stack on a column the stack folded',
      [
        stack,
        {
          id: 'f',
          owner: 'data',
          kind: 'filter',
          match: 'all',
          conditions: [{ column: 'year', op: 'equals', value: '2024' }],
        },
      ],
      'The filter field is missing from the source.',
    ],
  ])('refuses %s', (_name, recipe, message) => {
    expect(() => prepareProject(table, recipe)).toThrow(message);
  });
});
