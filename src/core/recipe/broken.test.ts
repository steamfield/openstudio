import { describe, expect, it } from 'vitest';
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

describe('stepColumns', () => {
  it.each<[string, RecipeStep, string[]]>([
    ['lists a filter’s columns once each', westOnly, ['Region']],
    ['lists a summary’s grouping columns and then its field', sumByYear, ['year', 'value']],
    ['leaves out the field a count ignores', countByRegion, ['Region']],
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
      { step: westOnly, missing: ['Region'] },
      { step: sumByYear, missing: ['value'] },
      { step: countByRegion, missing: ['Region'] },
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
      { step: onCount, missing: ['Row count'] },
    ]);
  });
});
