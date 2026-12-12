import { describe, expect, it, test } from 'vitest';
import { CellReadError } from '../errors';
import { columnFormat, readCell, readValue } from './cells';
import { isPercentFormat, PLAIN_NUMBER } from './numbers';
import type { ColumnFormat } from './types';

const euro: ColumnFormat = {
  type: 'number',
  number: { decimal: ',', group: '.', prefix: '', suffix: ' €', parensNegative: false },
};

test.each<{ kind: string; format: ColumnFormat; text: string; column: string; message: string }>([
  {
    kind: 'number',
    format: { type: 'number', number: PLAIN_NUMBER },
    text: '8.1*',
    column: 'Rate',
    message: "“8.1*” isn't a number. Rate reads numbers like 1234.5.",
  },
  {
    kind: 'percent',
    format: { type: 'number', number: { ...PLAIN_NUMBER, suffix: '%' } },
    text: '8.1*',
    column: 'Share',
    message: "“8.1*” isn't a number. Share reads numbers like 1234.5%.",
  },
  {
    kind: 'decimal-comma number',
    format: { type: 'number', number: { ...PLAIN_NUMBER, decimal: ',' } },
    text: '8,1*',
    column: 'Rate',
    message: "“8,1*” isn't a number. Rate reads numbers like 1234,5.",
  },
  {
    kind: 'ISO date',
    format: { type: 'date', date: 'ISO' },
    text: 'soon',
    column: 'Day',
    message: "“soon” isn't a date. Day reads dates like YYYY-MM-DD.",
  },
  {
    kind: 'day-first date',
    format: { type: 'date', date: 'DD/MM/YYYY' },
    text: 'soon',
    column: 'Day',
    message: "“soon” isn't a date. Day reads dates like DD/MM/YYYY.",
  },
])('A rejected $kind names the column and expected form', ({ format, text, column, message }) => {
  expect(() => readCell(text, format, column)).toThrowError(new CellReadError(message));
});

describe('columnFormat', () => {
  it.each([
    ['number', { type: 'number', number: PLAIN_NUMBER }],
    ['date', { type: 'date', date: 'ISO' }],
    ['text', { type: 'text' }],
  ] as const)('gives the strict %s format when none is stored', (type, expected) => {
    expect(columnFormat(type)).toEqual(expected);
  });

  it.each(['number', 'date', 'text'] as const)('gives the stored format for %s', (type) => {
    const stored: ColumnFormat = { type: 'date', date: 'DD/MM/YYYY' };
    expect(columnFormat(type, stored)).toBe(stored);
  });
});

describe('readValue', () => {
  it('reads a value under the format', () => {
    expect(readValue('1.234,5 €', euro)).toBe(1234.5);
    expect(readValue('2024-03-01', { type: 'date', date: 'ISO' })).toBe('2024-03-01');
  });

  it('gives null for empty text and placeholders', () => {
    expect(readValue('', euro)).toBeNull();
    expect(readValue(' n/a ', euro)).toBeNull();
  });

  it('gives undefined, without throwing, for text that does not read', () => {
    expect(readValue('8.1*', euro)).toBeUndefined();
    expect(readValue('soon', { type: 'date', date: 'ISO' })).toBeUndefined();
  });
});

describe('isPercentFormat', () => {
  const withSuffix = (suffix: string): ColumnFormat => ({
    type: 'number',
    number: { ...PLAIN_NUMBER, suffix },
  });

  it('is true for a percent suffix with or without a space', () => {
    expect(isPercentFormat(withSuffix(' %'))).toBe(true);
    expect(isPercentFormat(withSuffix('%'))).toBe(true);
  });

  it('is false for other suffixes, other types and no format', () => {
    expect(isPercentFormat({ type: 'number', number: { ...PLAIN_NUMBER, prefix: '$' } })).toBe(
      false,
    );
    expect(isPercentFormat({ type: 'text' })).toBe(false);
    expect(isPercentFormat(undefined)).toBe(false);
  });
});
