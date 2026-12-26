/** The number format a new table gives a column of fractions. */
import { describe, expect, it } from 'vitest';
import { startingDecimals } from './starting-decimals';

/** The format a column named Rate starts with when it holds `values`. */
function formatFor(values: unknown[]): string | undefined {
  return startingDecimals({ data: values.map((Rate) => ({ Rate })) }, 'Rate');
}

describe('startingDecimals', () => {
  it.each([
    ['one decimal when no value has more', [4.5, 3, 1200.5], ',.1f'],
    ['the decimals of its longest value, wherever that row is', [4, 4.5, 3.25], ',.2f'],
    ['two decimals at most', [4.5, 6.12345], ',.2f'],
    ['its sign and size ignored', [-0.5, 0, 12_000.25], ',.2f'],
  ])('gives a column %s', (_rule, values, format) => {
    expect(formatFor(values)).toBe(format);
  });

  it.each([
    ['whole numbers', [4, 1200, 0]],
    ['a value that two decimals would show as zero', [4.5, 0.001]],
    ['a negative value that two decimals would show as zero', [4.5, -0.004]],
    ['text', ['Ohio', 'Utah']],
    ['numbers held as text', ['4.5', '3.25']],
    ['no values', [null, undefined, '']],
    ['no rows', []],
  ])('leaves a column with %s in the automatic format', (_kind, values) => {
    expect(formatFor(values)).toBeUndefined();
  });

  it('counts only finite numbers in a number column', () => {
    const data = [4.5, Number.NaN, Number.POSITIVE_INFINITY, null, '3.125'].map((Rate) => ({
      Rate,
    }));
    expect(startingDecimals({ data, fields: { Rate: { type: 'number' } } }, 'Rate')).toBe(',.1f');
  });

  it('leaves a column that identifies the rows alone', () => {
    const data = [{ Code: 1.5 }, { Code: 2.5 }];
    expect([
      startingDecimals({ data }, 'Code'),
      startingDecimals({ data, rowKey: 'Code' }, 'Code'),
      startingDecimals({ data, fields: { Code: { type: 'number', role: 'identity' } } }, 'Code'),
    ]).toEqual([',.1f', undefined, undefined]);
  });

  it('reads all of a long column', () => {
    const values = Array.from({ length: 20_000 }, (_, index) => index);
    expect(formatFor([...values, 0.25])).toBe(',.2f');
  });
});
