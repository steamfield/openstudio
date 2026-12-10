import { describe, expect, it } from 'vitest';
import { after as applying, counter } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import type { StudioProject } from '../project';
import type { FilterCondition } from './types';

/**
 * The filter step through `recipe.setFilter`: every comparison on a number, a date and a text
 * column, how conditions combine, and the canonical values it stores. Rows come out of the real
 * operation and recipe engine, so each case compares whole prepared rows.
 */

/** A pasted table as the new-chart screen makes it, with row identities `1`, `2` and on. */
function pasted(text: string): StudioProject {
  return tableProject(importDelimited(text, counter()));
}

/** `project` with a filter of `conditions`, as the control applies it. */
function filtered(
  project: StudioProject,
  conditions: FilterCondition[],
  match: 'all' | 'any' = 'all',
): StudioProject {
  return applying(project, 'recipe.setFilter', { match, conditions });
}

/** The whole source rows of `project` whose `Name` is in `names`, in source order. */
function sourceRows(project: StudioProject, names: string[]) {
  return project.source.filter((row) => names.includes(String(row.Name)));
}

const COMPARISONS = pasted(
  [
    'Name,Rate,Date,Note',
    'Ada,2,2020-01-15,alpha',
    'Bo,10,2021-06-01,delta',
    'Cy,2.5,2019-12-31,gamma',
    'Di,7,2020-01-15,beta',
    'Ed,1.5,2022-03-01,alpha',
  ].join('\n'),
);

type Case = [FilterCondition, string[]];

const NUMBER_CASES: Case[] = [
  [{ column: 'Rate', op: 'equals', value: '2' }, ['Ada']],
  [{ column: 'Rate', op: 'notEquals', value: '2' }, ['Bo', 'Cy', 'Di', 'Ed']],
  // 10 is greater than 2.5 as a number and smaller as text.
  [{ column: 'Rate', op: 'gt', value: '2.5' }, ['Bo', 'Di']],
  [{ column: 'Rate', op: 'gte', value: '2.5' }, ['Bo', 'Cy', 'Di']],
  [{ column: 'Rate', op: 'lt', value: '7' }, ['Ada', 'Cy', 'Ed']],
  [{ column: 'Rate', op: 'lte', value: '7' }, ['Ada', 'Cy', 'Di', 'Ed']],
  [{ column: 'Rate', op: 'oneOf', values: ['2', '7'] }, ['Ada', 'Di']],
];
const DATE_CASES: Case[] = [
  [{ column: 'Date', op: 'equals', value: '2020-01-15' }, ['Ada', 'Di']],
  [{ column: 'Date', op: 'notEquals', value: '2020-01-15' }, ['Bo', 'Cy', 'Ed']],
  [{ column: 'Date', op: 'gt', value: '2020-01-15' }, ['Bo', 'Ed']],
  [{ column: 'Date', op: 'gte', value: '2020-01-15' }, ['Ada', 'Bo', 'Di', 'Ed']],
  [{ column: 'Date', op: 'lt', value: '2020-01-15' }, ['Cy']],
  [{ column: 'Date', op: 'lte', value: '2020-01-15' }, ['Ada', 'Cy', 'Di']],
  [{ column: 'Date', op: 'oneOf', values: ['2019-12-31', '2022-03-01'] }, ['Cy', 'Ed']],
];
const TEXT_CASES: Case[] = [
  [{ column: 'Note', op: 'equals', value: 'alpha' }, ['Ada', 'Ed']],
  [{ column: 'Note', op: 'notEquals', value: 'alpha' }, ['Bo', 'Cy', 'Di']],
  [{ column: 'Note', op: 'gt', value: 'beta' }, ['Bo', 'Cy']],
  [{ column: 'Note', op: 'gte', value: 'beta' }, ['Bo', 'Cy', 'Di']],
  [{ column: 'Note', op: 'lt', value: 'gamma' }, ['Ada', 'Bo', 'Di', 'Ed']],
  [{ column: 'Note', op: 'lte', value: 'beta' }, ['Ada', 'Di', 'Ed']],
  [{ column: 'Note', op: 'oneOf', values: ['alpha', 'gamma'] }, ['Ada', 'Cy', 'Ed']],
];

describe('filter comparisons', () => {
  it.each([
    ['a number', NUMBER_CASES],
    ['a date', DATE_CASES],
    ['text', TEXT_CASES],
  ] as const)('keeps the rows each comparison matches on %s', (_kind, cases) => {
    for (const [condition, names] of cases) {
      const { spec } = filtered(COMPARISONS, [condition]);
      expect(spec.data, JSON.stringify(condition)).toEqual(sourceRows(COMPARISONS, names));
    }
  });

  const EMPTINESS = pasted(
    ['Name,Rate,Date,Note', 'Ada,2,2020-01-15,alpha', 'Bo,,,', 'Cy,2.5,2019-12-31,gamma'].join(
      '\n',
    ),
  );

  it.each(['Rate', 'Date', 'Note'])('tells empty from filled values in %s', (column) => {
    const empty = filtered(EMPTINESS, [{ column, op: 'isEmpty' }]);
    expect(empty.spec.data).toEqual(sourceRows(EMPTINESS, ['Bo']));
    const filled = filtered(EMPTINESS, [{ column, op: 'isNotEmpty' }]);
    expect(filled.spec.data).toEqual(sourceRows(EMPTINESS, ['Ada', 'Cy']));
  });

  it('gives different rows for match all and match any on the same two conditions', () => {
    const conditions: FilterCondition[] = [
      { column: 'Rate', op: 'gt', value: '2' },
      { column: 'Note', op: 'equals', value: 'gamma' },
    ];
    expect(filtered(COMPARISONS, conditions, 'all').spec.data).toEqual(
      sourceRows(COMPARISONS, ['Cy']),
    );
    expect(filtered(COMPARISONS, conditions, 'any').spec.data).toEqual(
      sourceRows(COMPARISONS, ['Bo', 'Cy', 'Di']),
    );
  });
});

describe('recipe.setFilter', () => {
  it('stores a step with a new id and names it by its conditions', () => {
    const one = run(COMPARISONS, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'gte', value: '5' }],
    });
    expect(one).toMatchObject({ ok: true, label: 'Filter rows: Rate ≥ 5' });
    expect(one.ok && one.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'Rate', op: 'gte', value: '5' }],
      },
    ]);
    const three = run(COMPARISONS, 'recipe.setFilter', {
      match: 'any',
      conditions: [
        { column: 'Rate', op: 'gte', value: '5' },
        { column: 'Note', op: 'isEmpty' },
        { column: 'Date', op: 'lt', value: '2020-01-01' },
      ],
    });
    expect(three).toMatchObject({ ok: true, label: 'Filter rows: 3 conditions' });
  });

  it('stores a value typed in the column’s format as the number it reads as', () => {
    const rates = pasted('Name;Rate\nNorth;1.234,5\nSouth;2.000\nWest;1.000');
    const result = run(rates, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'gte', value: '1.234,5' }],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'Rate', op: 'gte', value: '1234.5' }],
      },
    ]);
    expect(result.project.spec.data).toEqual(rates.source.slice(0, 2));
  });

  it('stores each value of "is one of" canonically too', () => {
    const rates = pasted('Name;Rate\nNorth;1.234,5\nSouth;2.000\nWest;1.000');
    const result = run(rates, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'oneOf', values: ['1.234,5', '1.000'] }],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe[0]).toMatchObject({
      conditions: [{ column: 'Rate', op: 'oneOf', values: ['1234.5', '1000'] }],
    });
    expect(result.project.spec.data).toEqual([rates.source[0], rates.source[2]]);
  });

  it('refuses a value that does not read in the column with the cell sentence, changing nothing', () => {
    const result = run(COMPARISONS, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Rate', op: 'gt', value: '8.1*' }],
    });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.message).toContain(
      "“8.1*” isn't a number. Rate reads numbers like 1234.5.",
    );
  });

  it('refuses a condition on a column the source lacks', () => {
    const result = run(COMPARISONS, 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'Missing', op: 'isEmpty' }],
    });
    expect(!result.ok && result.message).toBe('The filter field is missing from the source.');
  });

  it('edits the step with the given id in place and removes it with recipe.clearFilter', () => {
    const first = filtered(COMPARISONS, [{ column: 'Rate', op: 'gt', value: '5' }]);
    const [{ id }] = first.recipe;
    const edited = applying(first, 'recipe.setFilter', {
      id,
      match: 'any',
      conditions: [
        { column: 'Rate', op: 'lt', value: '2' },
        { column: 'Note', op: 'equals', value: 'gamma' },
      ],
    });
    expect(edited.recipe).toEqual([
      {
        id,
        owner: 'data',
        kind: 'filter',
        match: 'any',
        conditions: [
          { column: 'Rate', op: 'lt', value: '2' },
          { column: 'Note', op: 'equals', value: 'gamma' },
        ],
      },
    ]);
    expect(edited.spec.data).toEqual(sourceRows(COMPARISONS, ['Cy', 'Ed']));
    const cleared = run(edited, 'recipe.clearFilter', { id });
    expect(cleared).toMatchObject({ ok: true, label: 'Remove the filter' });
    expect(cleared.ok && cleared.project.spec.data).toEqual(COMPARISONS.source);
    expect(run(edited, 'recipe.clearFilter', { id: 'nope' })).toMatchObject({ ok: false });
  });
});
