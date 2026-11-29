import { describe, expect, it } from 'vitest';
import { detectNumberFormat, numberText, readNumber } from './numbers';
import type { NumberFormat } from './types';

const PLAIN: NumberFormat = {
  decimal: '.',
  group: '',
  prefix: '',
  suffix: '',
  parensNegative: false,
};

/** A number format that differs from the plain one in `changes`. */
function format(changes: Partial<NumberFormat>): NumberFormat {
  return { ...PLAIN, ...changes };
}

const COMMA_GROUPS = format({ group: ',' });
const DOT_GROUPS = format({ decimal: ',', group: '.' });
const DECIMAL_COMMA = format({ decimal: ',' });
const SPACE_GROUPS = format({ decimal: ',', group: ' ' });

describe('numbers in every written format', () => {
  it.each<[string, NumberFormat, number]>([
    ['1234.5', PLAIN, 1234.5],
    ['1,234.5', COMMA_GROUPS, 1234.5],
    ['1,234,567', COMMA_GROUPS, 1234567],
    ['1.234,5', DOT_GROUPS, 1234.5],
    ['1.234.567,89', DOT_GROUPS, 1234567.89],
    ['1 234,5', SPACE_GROUPS, 1234.5],
    ['1 234,5', SPACE_GROUPS, 1234.5],
    ['1 234,5', SPACE_GROUPS, 1234.5],
    ["1'234.5", format({ group: "'" }), 1234.5],
    ['$1,234', format({ group: ',', prefix: '$' }), 1234],
    ['-$5', format({ prefix: '$' }), -5],
    ['$-5', format({ prefix: '$' }), -5],
    ['€1.234,50', format({ decimal: ',', group: '.', prefix: '€' }), 1234.5],
    ['1.234,50 €', format({ decimal: ',', group: '.', suffix: ' €' }), 1234.5],
    ['USD 12', format({ prefix: 'USD ' }), 12],
    ['12%', format({ suffix: '%' }), 12],
    ['12,5 %', format({ decimal: ',', suffix: ' %' }), 12.5],
    ['(1,234)', format({ group: ',', parensNegative: true }), -1234],
    ['−3.2', PLAIN, -3.2],
    ['+3.2', PLAIN, 3.2],
    ['1e6', PLAIN, 1_000_000],
  ])('“%s” is detected and read as written', (text, expected, value) => {
    expect(detectNumberFormat([text])).toEqual({ format: expected, matched: 1 });
    expect(readNumber(text, expected)).toBe(value);
  });

  it('reads an exponent only in the plain format', () => {
    expect(readNumber('1e6', COMMA_GROUPS)).toBeNull();
  });

  it.each<[number, NumberFormat, string]>([
    [1234.5, DOT_GROUPS, '1.234,5'],
    [1234567, COMMA_GROUPS, '1,234,567'],
    [1234.5, SPACE_GROUPS, '1 234,5'],
    [1234.5, format({ group: "'" }), "1'234.5"],
    [-5, format({ prefix: '$' }), '-$5'],
    [12.5, format({ decimal: ',', suffix: ' %' }), '12,5 %'],
    [-1234, format({ group: ',', parensNegative: true }), '(1,234)'],
    [1234.5, PLAIN, '1234.5'],
  ])('numberText writes %d back in its format as “%s”', (value, written, text) => {
    expect(numberText(value, written)).toBe(text);
  });
});

describe('number near misses', () => {
  it('reads 1,23 as a decimal comma when no value proves comma grouping', () => {
    expect(detectNumberFormat(['1,23'])).toEqual({ format: DECIMAL_COMMA, matched: 1 });
    expect(readNumber('1,23', DECIMAL_COMMA)).toBe(1.23);
    expect(detectNumberFormat(['1,23', '1,234,567', '2,345,678'])).toEqual({
      format: COMMA_GROUPS,
      matched: 2,
    });
  });

  it('does not read 1,2345 under comma grouping', () => {
    expect(readNumber('1,2345', COMMA_GROUPS)).toBeNull();
  });

  it('keeps values with leading zeros unread', () => {
    expect(detectNumberFormat(['007', '02134'])).toBeNull();
    expect(readNumber('007', PLAIN)).toBeNull();
  });

  it('reads 1.234 alone as a decimal point and 1,234 alone as comma grouping', () => {
    expect(detectNumberFormat(['1.234'])).toEqual({ format: PLAIN, matched: 1 });
    expect(readNumber('1.234', PLAIN)).toBe(1.234);
    expect(detectNumberFormat(['1,234'])).toEqual({ format: COMMA_GROUPS, matched: 1 });
    expect(readNumber('1,234', COMMA_GROUPS)).toBe(1234);
  });

  it('switches a column to a decimal comma when one value proves it', () => {
    expect(detectNumberFormat(['1,234', '1,5'])).toEqual({ format: DECIMAL_COMMA, matched: 2 });
    expect(readNumber('1,234', DECIMAL_COMMA)).toBe(1.234);
  });

  it('does not read two currencies as one format', () => {
    const dollars = format({ group: ',', prefix: '$' });
    expect(detectNumberFormat(['$1,234', '€5', '$2,500'])).toEqual({ format: dollars, matched: 2 });
    expect(readNumber('€5', dollars)).toBeNull();
  });

  it('does not read a bare number under a percent format', () => {
    const percent = format({ suffix: '%' });
    expect(detectNumberFormat(['12%', '12', '15%'])).toEqual({ format: percent, matched: 2 });
    expect(readNumber('12', percent)).toBeNull();
  });

  it('does not read a footnoted value', () => {
    expect(detectNumberFormat(['8.1*'])).toBeNull();
    expect(readNumber('8.1*', PLAIN)).toBeNull();
  });
});
