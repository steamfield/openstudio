/** Recovery calls for repeated observations. */
import { describe, expect, it } from 'vitest';
import { RepeatedObservationsError } from '../composition';
import { repeatFixes } from './repeat-fixes';

const error = new RepeatedObservationsError(2, ['region', 'panel', 'series'], 'sales');
const table = { name: 'chartType.choose', input: { type: 'table' } } as const;
const sum = {
  name: 'data.setSummary',
  input: { groupby: ['region', 'panel', 'series'], field: 'sales', op: 'sum' },
} as const;
const mean = {
  name: 'data.setSummary',
  input: { groupby: ['region', 'panel', 'series'], field: 'sales', op: 'mean' },
} as const;
const edit = {
  name: 'data.setCells' as const,
  input: { start: { row: 1, column: 'region' }, cells: [['West']] },
};
const choose = { name: 'chartType.choose', input: { type: 'bar' } } as const;

describe('repeat fixes', () => {
  it.each([
    ['no retry', undefined, [sum], [mean], [table]],
    ['data edit retry', edit, [sum, edit], [mean, edit], [table, edit]],
    ['choose retry', choose, [table, sum, choose], [table, mean, choose], [table]],
  ] as const)('returns every call and undo label with %s', (_name, retry, sumCalls, meanCalls, tableCalls) => {
    expect(repeatFixes(error, retry)).toEqual([
      { label: 'Sum', calls: sumCalls, undoLabel: 'Sum repeated categories' },
      { label: 'Average', calls: meanCalls, undoLabel: 'Average repeated categories' },
      { label: 'Show a table', calls: tableCalls, undoLabel: 'Show a table' },
    ]);
  });
});
