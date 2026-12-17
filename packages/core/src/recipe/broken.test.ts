import { describe, expect, it } from 'vitest';
import { brokenFilterChart } from '../../test/fixtures/broken-recipe';
import { preparationProblem, requireCurrentRows } from '../preparation';
import { brokenSteps, stepColumns } from './broken';
import type { RecipeStep } from './types';

const SOURCE = [
  { _rowId: '1', Region: 'West', year: 2024, value: 4 },
  { _rowId: '2', Region: 'East', year: 2025, value: 6 },
];

const westOnly: RecipeStep = {
  id: 'west',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [
    { column: 'Region', op: 'equals', value: 'West' },
    { column: 'Region', op: 'equals', value: 'East' },
  ],
};
const sumByYear: RecipeStep = {
  id: 'sum',
  owner: 'data',
  kind: 'summarize',
  op: 'sum',
  field: 'value',
  groupby: ['year'],
};
const countByRegion: RecipeStep = {
  id: 'count',
  owner: 'columns',
  kind: 'summarize',
  op: 'count',
  field: 'value',
  groupby: ['Region'],
};

const byRevenue: RecipeStep = {
  id: 'sort',
  owner: 'data',
  kind: 'sort',
  by: [
    { column: 'value', direction: 'descending' },
    { column: 'Region', direction: 'ascending' },
    { column: 'value', direction: 'ascending' },
  ],
};
const stackYears: RecipeStep = {
  id: 'stack',
  owner: 'columns',
  kind: 'stack',
  columns: ['year', 'value'],
  key: 'measure',
  value: 'amount',
};

describe('stepColumns', () => {
  it.each<[string, RecipeStep, string[]]>([
    ['lists a filter’s columns once each', westOnly, ['Region']],
    ['lists a summary’s grouping columns and then its field', sumByYear, ['year', 'value']],
    ['leaves out the field a count ignores', countByRegion, ['Region']],
    ['lists a sort’s key columns once each', byRevenue, ['value', 'Region']],
    ['lists a stack’s folded columns', stackYears, ['year', 'value']],
  ])('%s', (_, step, columns) => {
    expect(stepColumns(step)).toEqual(columns);
  });
});

describe('brokenSteps', () => {
  it('finds no broken step when the source has every column', () => {
    expect(brokenSteps(SOURCE, [westOnly, sumByYear])).toEqual([]);
  });

  it('marks each step that reads a missing column, with the columns it misses', () => {
    const source = SOURCE.map(({ _rowId, year }) => ({ _rowId, year }));
    expect(brokenSteps(source, [westOnly, sumByYear, countByRegion])).toEqual([
      { step: westOnly, missing: ['Region'], taken: [] },
      { step: sumByYear, missing: ['value'], taken: [] },
      { step: countByRegion, missing: ['Region'], taken: [] },
    ]);
  });

  it('does not mark a step that reads the column an earlier count wrote', () => {
    const onCount: RecipeStep = {
      id: 'many',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Row count', op: 'equals', value: '1' }],
    };
    expect(brokenSteps(SOURCE, [countByRegion, onCount])).toEqual([]);
    expect(brokenSteps(SOURCE, [onCount, countByRegion])).toEqual([
      { step: onCount, missing: ['Row count'], taken: [] },
    ]);
  });

  it('marks a sort and a Columns stack that read missing columns', () => {
    const source = SOURCE.map(({ _rowId, Region }) => ({ _rowId, Region }));
    expect(brokenSteps(source, [byRevenue, stackYears])).toEqual([
      { step: byRevenue, missing: ['value'], taken: [] },
      { step: stackYears, missing: ['year', 'value'], taken: [] },
    ]);
  });

  it('does not mark a step that reads the key or value an earlier stack wrote', () => {
    const onAmount: RecipeStep = {
      ...byRevenue,
      by: [{ column: 'amount', direction: 'ascending' }],
    };
    expect(brokenSteps(SOURCE, [stackYears, onAmount])).toEqual([]);
    expect(brokenSteps(SOURCE, [onAmount, stackYears])).toEqual([
      { step: onAmount, missing: ['amount'], taken: [] },
    ]);
  });

  it('marks a step that reads a column the summary before it dropped, and its stack identity as available', () => {
    expect(brokenSteps(SOURCE, [sumByYear, westOnly])).toEqual([
      { step: westOnly, missing: ['Region'], taken: [] },
    ]);
    const onIdentity: RecipeStep = {
      ...byRevenue,
      by: [{ column: '_studioStack', direction: 'ascending' }],
    };
    expect(brokenSteps(SOURCE, [stackYears, onIdentity])).toEqual([]);
  });
});

it('explains a derived output collision without treating it as a missing input', () => {
  const project = brokenFilterChart();
  project.recipe = [
    {
      id: 'derived',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'value', field2: 'value' }, as: 'year' },
    },
  ];
  const message =
    'Showing previous data. The derived column year already exists. Repair the recipe before using these rows.';
  expect(preparationProblem(project)).toBe(message);
  expect(() => requireCurrentRows(project)).toThrow(message);
});

it('does not name a missing column marked as a source identity', () => {
  const project = brokenFilterChart();
  project.sourceFields = { ...project.sourceFields, Region: { role: 'identity' } };
  expect(preparationProblem(project)).toBe(
    'Showing previous data. Filter needs a row identifier. Repair the recipe before using these rows.',
  );
});
