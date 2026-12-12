import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { after as applying, counter } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareSpec } from '../prepare-spec';
import type { StudioProject } from '../project';
import { runRecipe } from './run';
import type { RecipeStep } from './types';

/**
 * Stacking: the rows a stack step gives, the operation that adds it and its refusals, and what
 * the chart can use afterwards. Operations and the recipe runner are the real ones.
 */

const COMPANIES = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
const WIDE = dataTable([
  {
    year: '2019',
    Region: 'US',
    Apple: '260',
    Microsoft: '126',
    Alphabet: '162',
    Amazon: '280',
    Meta: '71',
  },
  {
    year: '2020',
    Region: 'US',
    Apple: '274',
    Microsoft: '143',
    Alphabet: '183',
    Amazon: '386',
    Meta: '86',
  },
  {
    year: '2021',
    Region: 'EU',
    Apple: '366',
    Microsoft: '168',
    Alphabet: '258',
    Amazon: '470',
    Meta: '118',
  },
]).csv;

/** The wide table as a pasted table project, with row identities `1`, `2` and `3`. */
function wideProject(): StudioProject {
  return tableProject(importDelimited(WIDE, counter()));
}

const stackStep: RecipeStep = {
  id: 'companies',
  owner: 'data',
  kind: 'stack',
  columns: COMPANIES,
  key: 'company',
  value: 'revenue',
};

describe('running a stack step', () => {
  it('gives one row per listed column for each source row, in source order, with the rest carried over', () => {
    const source: DataRow[] = dataTable([
      {
        _rowId: 'r1',
        year: '2019',
        Region: 'US',
        Apple: 260,
        Microsoft: 126,
        Alphabet: 162,
        Amazon: 280,
        Meta: 71,
      },
      {
        _rowId: 'r2',
        year: '2020',
        Region: 'EU',
        Apple: 274,
        Microsoft: 143,
        Alphabet: 183,
        Amazon: 386,
        Meta: 86,
      },
    ]).rows;
    const rows = runRecipe(source, [stackStep], '_rowId');
    const expected = source.flatMap(({ _rowId, year, Region, ...columns }) =>
      COMPANIES.map((company) => ({
        _rowId,
        year,
        Region,
        company,
        revenue: columns[company],
        _studioStack: JSON.stringify([_rowId, company]),
      })),
    );
    expect(rows).toHaveLength(10);
    expect(rows).toEqual(expected);
    expect(rows.map((row) => `${row.year} ${row.company}`)).toEqual([
      ...COMPANIES.map((company) => `2019 ${company}`),
      ...COMPANIES.map((company) => `2020 ${company}`),
    ]);
  });

  it('folds the columns in the step’s order, not the source’s', () => {
    const source: DataRow[] = dataTable([{ _rowId: 'r1', Apple: 1, Meta: 2, Amazon: 3 }]).rows;
    const step: RecipeStep = { ...stackStep, columns: ['Meta', 'Apple'], key: 'k', value: 'v' };
    expect(runRecipe(source, [step], '_rowId')).toEqual([
      { _rowId: 'r1', Amazon: 3, k: 'Meta', v: 2, _studioStack: JSON.stringify(['r1', 'Meta']) },
      { _rowId: 'r1', Amazon: 3, k: 'Apple', v: 1, _studioStack: JSON.stringify(['r1', 'Apple']) },
    ]);
  });

  it('does not change the source rows', () => {
    const source: DataRow[] = dataTable([{ _rowId: 'r1', Apple: 1, Meta: 2 }]).rows;
    const copy = structuredClone(source);
    runRecipe(source, [{ ...stackStep, columns: ['Apple', 'Meta'] }], '_rowId');
    expect(source).toEqual(copy);
  });

  it('gives every row of a second stack its own identity and leaves a single stack’s keys as they were', () => {
    const source: DataRow[] = dataTable([
      { _rowId: 'r1', A: 1, B: 2, C: 3, D: 4 },
      { _rowId: 'r2', A: 5, B: 6, C: 7, D: 8 },
    ]).rows;
    const first: RecipeStep = {
      ...stackStep,
      id: 'ab',
      columns: ['A', 'B'],
      key: 'k1',
      value: 'v1',
    };
    const second: RecipeStep = {
      ...stackStep,
      id: 'cd',
      owner: 'columns',
      columns: ['C', 'D'],
      key: 'k2',
      value: 'v2',
    };
    const single = runRecipe(source, [first], '_rowId');
    const firstIdentities = ['r1', 'r2'].flatMap((id) =>
      ['A', 'B'].map((column) => JSON.stringify([id, column])),
    );
    expect(single.map((row) => row._studioStack)).toEqual(firstIdentities);

    const both = runRecipe(source, [first, second], '_rowId');
    expect(both.map((row) => row.__studioStack)).toEqual(
      firstIdentities.flatMap((identity) => ['C', 'D'].map((c) => JSON.stringify([identity, c]))),
    );
    expect(new Set(both.map((row) => row.__studioStack)).size).toBe(8);
  });
});

describe('recipe.stack', () => {
  it('adds a Data step, names it, and prepares five rows for each source row', () => {
    const start = wideProject();
    const result = run(start, 'recipe.stack', {
      columns: COMPANIES,
      key: 'company',
      value: 'revenue',
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Stack 5 columns into company / revenue');
    expect(result.project.recipe).toEqual([{ ...stackStep, id: 'phase-3-id' }]);
    const stacked = result.project.spec.data;
    expect(stacked).toHaveLength(15);
    expect(stacked.slice(0, 5)).toEqual(
      COMPANIES.map((company, index) => ({
        _rowId: '1',
        year: '2019',
        Region: 'US',
        company,
        revenue: [260, 126, 162, 280, 71][index],
        _studioStack: JSON.stringify(['1', company]),
      })),
    );
    expect(stacked.map((row) => row._rowId)).toEqual(
      ['1', '2', '3'].flatMap((id) => COMPANIES.map(() => id)),
    );
  });

  it('refuses columns of different types with the sentence naming both', () => {
    const start = tableProject(
      importDelimited(
        dataTable([
          { Name: 'Ada', Rate: '2', Note: 'alpha' },
          { Name: 'Bo', Rate: '3', Note: 'beta' },
        ]).csv,
        counter(),
      ),
    );
    const result = run(start, 'recipe.stack', { columns: ['Rate', 'Note'], key: 'k', value: 'v' });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.message).toBe(
      'Stack columns of one type. Rate is a number and Note is text.',
    );
  });

  it('refuses fewer than two columns', () => {
    const result = run(wideProject(), 'recipe.stack', {
      columns: ['Apple'],
      key: 'company',
      value: 'revenue',
    });
    expect(!result.ok && result.message).toBe('Choose at least two columns to stack.');
  });

  it.each([
    ['a key that is a column the stack keeps', 'year', 'revenue'],
    ['a value that is a column the stack keeps', 'company', 'Region'],
    ['the same name for key and value', 'revenue', 'revenue'],
    ['an empty key', '', 'revenue'],
  ])('refuses %s with the heading sentence and adds no step', (_name, key, value) => {
    const result = run(wideProject(), 'recipe.stack', { columns: COMPANIES, key, value });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.message).toBe('Give every column a unique, nonempty heading.');
  });

  it('edits the step with the given id in place', () => {
    const first = applying(wideProject(), 'recipe.stack', {
      columns: COMPANIES,
      key: 'company',
      value: 'revenue',
    });
    const edited = applying(first, 'recipe.stack', {
      id: 'phase-3-id',
      columns: ['Apple', 'Meta'],
      key: 'company',
      value: 'revenue',
    });
    expect(edited.recipe).toEqual([{ ...stackStep, id: 'phase-3-id', columns: ['Apple', 'Meta'] }]);
    expect(edited.spec.data).toHaveLength(6);
  });
});

describe('a chart over a stack', () => {
  /** Lines of revenue by year, one line per company, over the stacked wide table. */
  function stackedLines(): StudioProject {
    const stacked = applying(wideProject(), 'recipe.stack', {
      columns: COMPANIES,
      key: 'company',
      value: 'revenue',
    });
    const assignment = { labels: ['year'], values: ['revenue'], groupBy: ['company'] };
    return applying(stacked, 'chartType.choose', { type: 'line', assignment });
  }

  it('identifies each plotted row by its stack identity, not by the source row that repeats', () => {
    const project = stackedLines();
    const spec = prepareSpec(project, project.recipe);
    const { encoding } = spec as unknown as { encoding: Record<string, unknown> };
    expect(encoding.key).toEqual({ field: '_studioStack', type: 'nominal' });
    expect(new Set(spec.data.map((row) => row._studioStack)).size).toBe(15);
  });

  it('plots five series over the key and value columns', () => {
    const { spec } = stackedLines();
    const { encoding } = spec as unknown as { encoding: Record<string, { field: string }> };
    expect([encoding.y.field, encoding.color.field]).toEqual(['revenue', 'company']);
    expect(spec.data.map((row) => row.company)).toEqual(
      ['2019', '2020', '2021'].flatMap(() => COMPANIES),
    );
    expect(new Set(spec.data.map((row) => row.company))).toEqual(new Set(COMPANIES));
  });
});
