import { describe, expect, it } from 'vitest';
import {
  after as afterOperation,
  brokenFilterChart,
  counter,
  westOnly,
} from '../test/fixtures/broken-recipe';
import { expectEdit } from '../test/fixtures/operation-assertions';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { tableProject } from './new-chart';
import { parseProject, prepareProject, type StudioProject, serializeProject } from './project';
import { brokenSteps } from './recipe/broken';
import type { RecipeStep } from './recipe/types';
import { shippedData } from './shipped-data';

/**
 * Preparing a recipe with a broken step (one that reads a column the source no longer has, as a
 * replace leaves it): the chart keeps its last good rows through a prepare, a reload and a source
 * edit, while a new step on a missing column is still refused. Also each step kind's column check.
 */

const broken = brokenFilterChart();

/**
 * `broken` as preparing it leaves it: the fixture's last good rows still hold Region, which the
 * new source lacks and only the broken filter read, so they lose it.
 */
const settled = {
  ...broken,
  spec: {
    ...broken.spec,
    data: broken.spec.data.map(({ Region: _region, ...row }) => row),
  },
};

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
    expect(prepareProject(broken, broken.recipe)).toEqual(settled);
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
    expect(reopened.spec.data).toEqual(settled.spec.data);
  });

  it('records a cell edit while broken and leaves the chart rows as they were', () => {
    const [first, ...rest] = broken.source;
    if (!first) throw new Error('The fixture has no rows.');
    expectEdit(
      broken,
      { name: 'data.setCells', input: { start: { row: 0, column: 'value' }, cells: [['9']] } },
      { ...settled, source: [{ ...first, value: 9 }, ...rest] },
      'Edit value, row 1',
    );
  });
});

const table = tableProject(
  importDelimited(
    dataTable([
      { Region: 'West', year: '2024', value: '4' },
      { Region: 'East', year: '2024', value: '6' },
      { Region: 'West', year: '2025', value: '5' },
    ]).csv,
    counter(),
  ),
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

describe('column changes while a step is broken', () => {
  /**
   * A bar chart of Value by Region over Extra-filtered rows that publishes Region, Value and
   * Note, after a replace with `Region,Value,Note` rows that has no Extra: the filter is broken
   * and `spec.data` still holds the last good rows.
   */
  function brokenBar(): StudioProject {
    const start = tableProject(
      importDelimited(
        dataTable([
          { Region: 'North', Value: '10', Note: 's1', Extra: 'a' },
          { Region: 'South', Value: '20', Note: 's2', Extra: 'b' },
        ]).csv,
        counter('r'),
      ),
    );
    const bar = afterOperation(start, 'chartType.choose', {
      type: 'column',
      assignment: { labels: ['Region'], values: ['Value'] },
    });
    const filtered = afterOperation(bar, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Extra', op: 'isNotEmpty' }],
    });
    const published = { ...filtered, published: { columns: ['Region', 'Value', 'Note'] } };
    const imported = importDelimited(
      dataTable([
        { Region: 'North', Value: '11', Note: 's1' },
        { Region: 'South', Value: '21', Note: 's2' },
      ]).csv,
      counter('n'),
    );
    return afterOperation(published, 'data.replaceData', { imported, mapping: {} });
  }

  /** The prepared rows' keys, without the row identity. */
  function dataKeys(project: StudioProject): string[] {
    return [...new Set(project.spec.data.flatMap(Object.keys))].filter((key) => key !== '_rowId');
  }

  const LAST_GOOD = [
    { Region: 'North', Value: 10, Note: 's1' },
    { Region: 'South', Value: 20, Note: 's2' },
  ];
  const WITHOUT_NOTE = LAST_GOOD.map(({ Note: _note, ...row }) => row);

  it('keeps the last good values but drops a column the new source lacks', () => {
    const replaced = brokenBar();
    expect(brokenSteps(replaced.source, replaced.recipe)).toHaveLength(1);
    expect(dataKeys(replaced)).toEqual(['Region', 'Value', 'Note']);
    expect(shippedData(replaced).rows).toEqual(LAST_GOOD);
  });

  it('stops shipping a column hidden while a step is broken, and keeps it out when shown', () => {
    const hidden = afterOperation(brokenBar(), 'data.setColumnHidden', {
      column: 'Note',
      hidden: true,
    });
    expect(dataKeys(hidden)).toEqual(['Region', 'Value']);
    expect(shippedData(hidden).columns).toEqual(['Region', 'Value']);
    expect(shippedData(hidden).rows).toEqual(WITHOUT_NOTE);

    const shown = afterOperation(hidden, 'data.setColumnHidden', { column: 'Note', hidden: false });
    expect(shippedData(shown).rows).toEqual(WITHOUT_NOTE);
  });

  it('carries a rename into the last good rows and what ships', () => {
    const renamed = afterOperation(brokenBar(), 'data.renameColumn', {
      column: 'Note',
      name: 'Memo',
    });
    expect(dataKeys(renamed)).toEqual(['Region', 'Value', 'Memo']);
    expect(shippedData(renamed).columns).toEqual(['Region', 'Value', 'Memo']);
    expect(shippedData(renamed).rows).toEqual(
      LAST_GOOD.map(({ Note, ...row }) => ({ ...row, Memo: Note })),
    );
  });

  it('removes a deleted column from the last good rows', () => {
    const deleted = afterOperation(brokenBar(), 'data.deleteColumn', { column: 'Note' });
    expect(dataKeys(deleted)).toEqual(['Region', 'Value']);
    expect(shippedData(deleted).rows).toEqual(WITHOUT_NOTE);
  });
});
