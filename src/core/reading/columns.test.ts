import { describe, expect, it } from 'vitest';
import { readColumn } from './detect';
import type { ColumnFormat } from './types';

const PLAIN_NUMBER: ColumnFormat = {
  type: 'number',
  number: { decimal: '.', group: '', prefix: '', suffix: '', parensNegative: false },
};
const TEXT: ColumnFormat = { type: 'text' };
const PLACEHOLDERS = ['-', '–', '—', 'n/a', 'N/A', 'NA', '..', '…'];

describe('reading a column', () => {
  it('counts placeholders as empty in number and date columns', () => {
    expect(readColumn('Rate', ['1.5', ...PLACEHOLDERS, '2'])).toEqual({
      format: PLAIN_NUMBER,
      matched: 2,
      total: 2,
      unread: [],
    });
    expect(readColumn('Updated', ['2020-03-04', 'n/a', '', '2020-03-05'])).toEqual({
      format: { type: 'date', date: 'ISO' },
      matched: 2,
      total: 2,
      unread: [],
    });
  });

  it('reads an empty column as text with nothing counted', () => {
    expect(readColumn('Note', ['', 'n/a', ''])).toEqual({
      format: TEXT,
      matched: 0,
      total: 0,
      unread: [],
    });
  });

  it('reads 9 of 10 numbers as text with a number near miss and the unread row', () => {
    const rates = ['3.1', '4.7', '4.0', '3.3', '5.3', '8.1*', '4.2', '4.4', '3.3', '3.6'];
    expect(readColumn('Rate', rates)).toEqual({
      format: TEXT,
      matched: 10,
      total: 10,
      unread: [5],
      nearMiss: { format: PLAIN_NUMBER, matched: 9 },
    });
  });

  it('gives no near miss when fewer than half the values read', () => {
    const values = ['1', '2', '3', '4', 'a', 'b', 'c', 'd', 'e', 'f'];
    expect(readColumn('Code', values)).toEqual({
      format: TEXT,
      matched: 10,
      total: 10,
      unread: [],
    });
  });

  it('lists the first 20 unread rows when more do not read', () => {
    const values = Array.from({ length: 55 }, (_, row) => (row < 30 ? String(row + 1) : `x${row}`));
    expect(readColumn('Count', values)).toEqual({
      format: TEXT,
      matched: 55,
      total: 55,
      unread: Array.from({ length: 20 }, (_, index) => 30 + index),
      nearMiss: { format: PLAIN_NUMBER, matched: 30 },
    });
  });
});
