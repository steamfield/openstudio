import { describe, expect, it } from 'vitest';
import { dateText, detectDatePatterns, readDate } from './dates';
import type { DatePattern } from './types';

describe('dates in every pattern', () => {
  it.each<[string, string, DatePattern, string]>([
    ['2020', 'Year', 'YYYY', '2020'],
    ['2020-03', 'Month', 'YYYY-MM', '2020-03'],
    ['03/2020', 'Month', 'MM/YYYY', '2020-03'],
    ['Mar 2020', 'Month', 'MMM YYYY', '2020-03'],
    ['March 2020', 'Month', 'MMMM YYYY', '2020-03'],
    ['2021 Q1', 'Quarter', 'YYYY Qq', '2021-01'],
    ['Q1 2021', 'Quarter', 'Qq YYYY', '2021-01'],
    ['2021-Q1', 'Quarter', 'YYYY-Qq', '2021-01'],
    ['2020-03-04', 'Day', 'ISO', '2020-03-04'],
    ['14/03/2020', 'Day', 'DD/MM/YYYY', '2020-03-14'],
    ['03/14/2020', 'Day', 'MM/DD/YYYY', '2020-03-14'],
    ['14.03.2020', 'Day', 'DD.MM.YYYY', '2020-03-14'],
    ['4 Mar 2020', 'Day', 'D MMM YYYY', '2020-03-04'],
    ['Mar 4, 2020', 'Day', 'MMM D, YYYY', '2020-03-04'],
  ])('“%s” under “%s” is detected, read and written back', (text, heading, pattern, iso) => {
    expect(detectDatePatterns([text], heading)).toEqual({ patterns: [pattern], matched: 1 });
    expect(readDate(text, pattern)).toBe(iso);
    expect(dateText(iso, pattern)).toBe(text);
  });

  it('stores a quarter as its first month', () => {
    expect(readDate('2021 Q2', 'YYYY Qq')).toBe('2021-04');
    expect(readDate('Q4 2021', 'Qq YYYY')).toBe('2021-10');
    expect(readDate('2021-Q3', 'YYYY-Qq')).toBe('2021-07');
  });

  it('reads a timestamp with a zone as the full UTC timestamp, as today', () => {
    const stored = '2020-03-04T08:30:00.000Z';
    expect(detectDatePatterns(['2020-03-04T10:30:00+02:00'], 'Updated')).toEqual({
      patterns: ['ISO'],
      matched: 1,
    });
    expect(readDate('2020-03-04T10:30:00+02:00', 'ISO')).toBe(stored);
    expect(dateText(stored, 'ISO')).toBe(stored);
  });

  it('reads full month names in day patterns and writes the abbreviation back', () => {
    expect(detectDatePatterns(['4 March 2020'], 'Day')).toEqual({
      patterns: ['D MMM YYYY'],
      matched: 1,
    });
    expect(readDate('4 March 2020', 'D MMM YYYY')).toBe('2020-03-04');
    expect(readDate('March 4, 2020', 'MMM D, YYYY')).toBe('2020-03-04');
    expect(dateText('2020-03-04', 'MMM D, YYYY')).toBe('Mar 4, 2020');
  });

  it('reads month names in any case', () => {
    expect(readDate('mar 2020', 'MMM YYYY')).toBe('2020-03');
    expect(readDate('MARCH 2020', 'MMMM YYYY')).toBe('2020-03');
  });
});

describe('date near misses', () => {
  it('reads whole numbers as years only under a year-like heading', () => {
    expect(detectDatePatterns(['2020'], 'Count')).toBeNull();
    expect(detectDatePatterns(['2020'], 'Fiscal year')).toEqual({
      patterns: ['YYYY'],
      matched: 1,
    });
    expect(detectDatePatterns(['2020'], 'FY')).toEqual({ patterns: ['YYYY'], matched: 1 });
    expect(detectDatePatterns(['2020'], 'Yearbook')).toBeNull();
  });

  it('reads years only from 1000 to 2999', () => {
    expect(detectDatePatterns(['999'], 'Year')).toBeNull();
    expect(detectDatePatterns(['3000'], 'Year')).toBeNull();
  });

  it('does not read a day that is not in the calendar', () => {
    expect(readDate('31/02/2020', 'DD/MM/YYYY')).toBeNull();
    expect(detectDatePatterns(['31/02/2020'], 'Day')).toBeNull();
  });

  it('offers both day orders when every value fits both, day first listed first', () => {
    expect(detectDatePatterns(['03/04/2020', '05/06/2021'], 'Day')).toEqual({
      patterns: ['DD/MM/YYYY', 'MM/DD/YYYY'],
      matched: 2,
    });
  });

  it('settles on day first when one value can only be day first', () => {
    expect(detectDatePatterns(['03/04/2020', '05/06/2021', '14/03/2020'], 'Day')).toEqual({
      patterns: ['DD/MM/YYYY'],
      matched: 3,
    });
  });

  it('does not read two-digit years or month names in other languages', () => {
    expect(detectDatePatterns(['Mar 20'], 'Month')).toBeNull();
    expect(detectDatePatterns(['Marzo 2020'], 'Month')).toBeNull();
  });
});

describe('day patterns with one-digit days and months', () => {
  it('reads a US Excel export day as month first', () => {
    expect(readDate('3/14/2020', 'MM/DD/YYYY')).toBe('2020-03-14');
  });

  it('reads a one-digit month as day first', () => {
    expect(readDate('14/3/2020', 'DD/MM/YYYY')).toBe('2020-03-14');
  });

  it('reads one-digit dotted days', () => {
    expect(readDate('14.3.2020', 'DD.MM.YYYY')).toBe('2020-03-14');
  });

  it('offers both day orders for one-digit values that fit both, day first listed first', () => {
    expect(detectDatePatterns(['3/4/2020', '5/6/2021'], 'Day')).toEqual({
      patterns: ['DD/MM/YYYY', 'MM/DD/YYYY'],
      matched: 2,
    });
  });

  it('writes the padded form back', () => {
    expect(dateText('2020-03-14', 'MM/DD/YYYY')).toBe('03/14/2020');
  });
});
