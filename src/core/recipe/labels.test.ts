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
  ])('%s', (_, step, label) => {
    expect(stepLabel(step)).toBe(label);
  });
});
