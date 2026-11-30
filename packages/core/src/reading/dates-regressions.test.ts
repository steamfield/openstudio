import { describe, expect, it } from 'vitest';
import { dateText, detectDatePatterns, readDate } from './dates';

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
