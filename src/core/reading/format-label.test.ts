import { describe, expect, it } from 'vitest';
import { formatLabel } from './format-label';
import { PLAIN_NUMBER } from './numbers';
import type { ColumnFormat, NumberFormat } from './types';

function number(format: Partial<NumberFormat>): ColumnFormat {
  return { type: 'number', number: { ...PLAIN_NUMBER, ...format } };
}

describe('formatLabel', () => {
  it.each<[string, ColumnFormat | undefined, ColumnFormat['type']]>([
    ['Text', { type: 'text' }, 'text'],
    ['Text', undefined, 'text'],
    ['Number', undefined, 'number'],
    ['Number', number({}), 'number'],
    ['Number, as 1,234.5', number({ group: ',' }), 'number'],
    ['Number, as 1.234,5', number({ decimal: ',', group: '.' }), 'number'],
    ['Number, as $1,234', number({ group: ',', prefix: '$' }), 'number'],
    ['Number, as 12%', number({ suffix: '%' }), 'number'],
    ['Date', undefined, 'date'],
    ['Date, as YYYY', { type: 'date', date: 'YYYY' }, 'date'],
    ['Date, as Mar 2020', { type: 'date', date: 'MMM YYYY' }, 'date'],
    ['Date, as Q1 2021', { type: 'date', date: 'Qq YYYY' }, 'date'],
    ['Date, as DD/MM/YYYY', { type: 'date', date: 'DD/MM/YYYY' }, 'date'],
  ])('reads “%s” for %j', (label, format, type) => {
    expect(formatLabel(format, type)).toBe(label);
  });

  it('says how many values of a text column look like its near-miss format', () => {
    expect(
      formatLabel({ type: 'text' }, 'text', { format: number({}), matched: 9, total: 10 }),
    ).toBe('Text, 9 of 10 look like numbers');
    expect(
      formatLabel({ type: 'text' }, 'text', {
        format: { type: 'date', date: 'ISO' },
        matched: 1,
        total: 2,
      }),
    ).toBe('Text, 1 of 2 look like dates');
  });
});
