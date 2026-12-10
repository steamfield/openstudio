import { expect, test } from 'vitest';
import { CellReadError } from '../errors';
import { readCell } from './cells';
import { PLAIN_NUMBER } from './numbers';
import type { ColumnFormat } from './types';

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
