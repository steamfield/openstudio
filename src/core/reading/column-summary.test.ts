import { describe, expect, test } from 'vitest';
import { columnSummary } from './column-summary';

describe('columnSummary', () => {
  test('a number column gives its range as written, then its count', () => {
    expect(
      columnSummary('number', [1234.5, null, 2000.25, 3100], ['1,234.5', '', '2,000.25', '3,100']),
    ).toEqual(['From 1,234.5 to 3,100', '3 values, 1 missing']);
  });

  test('the range follows the values, not the order or the text', () => {
    expect(columnSummary('number', [10, -2, 9], ['10', '(2)', '9'])).toEqual([
      'From (2) to 10',
      '3 values, none missing',
    ]);
  });

  test('a number column with one distinct value has no range', () => {
    expect(columnSummary('number', [5, 5], ['5', '5'])).toEqual(['2 values, none missing']);
  });

  test('a text column counts distinct values and gaps', () => {
    expect(columnSummary('text', ['a', 'b', 'a', ''], ['a', 'b', 'a', ''])).toEqual([
      '3 values, 2 distinct, 1 missing',
    ]);
    expect(columnSummary('text', ['a'], ['a'])).toEqual(['1 value, 1 distinct, none missing']);
  });

  test('a date column gives its count only', () => {
    expect(columnSummary('date', ['2020', '2021'], ['2020', '2021'])).toEqual([
      '2 values, none missing',
    ]);
  });
});
