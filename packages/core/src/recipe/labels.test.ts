import { describe, expect, it } from 'vitest';
import { stepLabel } from './labels';
import type { RecipeStep } from './types';

describe('stepLabel', () => {
  it.each<[string, RecipeStep, string]>([
    [
      'names a one-condition filter',
      {
        id: 'f',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
      },
      'Filtered: Region = West',
    ],
    [
      'joins every condition with "and" and calls empty text empty',
      {
        id: 'f',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [
          { column: 'year', op: 'equals', value: '2024' },
          { column: 'Note', op: 'equals', value: '' },
        ],
      },
      'Filtered: year = 2024 and Note is empty',
    ],
    [
      'names a summary by its measure and grouping columns',
      {
        id: 's',
        owner: 'data',
        kind: 'summarize',
        op: 'sum',
        field: 'value',
        groupby: ['Region', 'year'],
      },
      'Summarized: sum of value by Region, year',
    ],
    [
      'names a count without its ignored field',
      {
        id: 's',
        owner: 'columns',
        kind: 'summarize',
        op: 'count',
        field: 'value',
        groupby: ['Region'],
      },
      'Summarized: count of rows by Region',
    ],
    [
      'writes every operator and joins conditions with "or" when any may match',
      {
        id: 'f',
        owner: 'data',
        kind: 'filter',
        match: 'any',
        conditions: [
          { column: 'year', op: 'gte', value: '2019' },
          { column: 'year', op: 'gt', value: '2019' },
          { column: 'year', op: 'lte', value: '2024' },
          { column: 'year', op: 'lt', value: '2024' },
          { column: 'Region', op: 'notEquals', value: 'West' },
          { column: 'company', op: 'oneOf', values: ['Apple', 'Meta'] },
          { column: 'company', op: 'oneOf', values: ['Apple'] },
          { column: 'Note', op: 'isEmpty' },
          { column: 'Note', op: 'isNotEmpty' },
        ],
      },
      'Filtered: year ≥ 2019 or year > 2019 or year ≤ 2024 or year < 2024 or Region ≠ West or company is one of 2 values or company is one of Apple or Note is empty or Note is not empty',
    ],
    [
      'names a sort by each key in turn',
      {
        id: 'o',
        owner: 'data',
        kind: 'sort',
        by: [
          { column: 'revenue', direction: 'descending' },
          { column: 'company', direction: 'ascending' },
        ],
      },
      'Sorted: revenue, largest first, then company, smallest first',
    ],
    [
      'names a stack by its column count and new names',
      {
        id: 'k',
        owner: 'columns',
        kind: 'stack',
        columns: ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'],
        key: 'company',
        value: 'revenue',
      },
      'Stacked 5 columns into company / revenue',
    ],
  ])('%s', (_, step, label) => {
    expect(stepLabel(step)).toBe(label);
  });
});

it('writes filter values through the column format it is given', () => {
  const step: RecipeStep = {
    id: 'f',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [
      { column: 'Rate', op: 'gte', value: '1234.5' },
      { column: 'Region', op: 'equals', value: 'West' },
    ],
  };
  const decimalComma = (column: string, value: string) =>
    column === 'Rate' ? value.replace('.', ',') : value;
  expect(stepLabel(step, decimalComma)).toBe('Filtered: Rate ≥ 1234,5 and Region = West');
});
