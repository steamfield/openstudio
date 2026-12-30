/** Recovery sequences that must survive each operation's validation. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { dataTable } from '../../test/generate/tables-custom';
import { profileColumns, readAssignment } from '../chart-types/assign';
import { suggestChartTypes } from '../chart-types/suggest';
import { RepeatedObservationsError, repeatedObservations } from '../composition';
import { newChartFromText, tableProject } from '../new-chart';
import { importedFromResult } from '../opendata/columnar';
import { newProject } from '../project';
import { applyOperation, applyOperations } from './apply';
import type { TypedOperationCall } from './registry';
import { availableRepeatFixes, type RepeatRetry, repeatFixes, repeatsCause } from './repeat-fixes';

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

const context = { now: () => 0, newId: () => 'repeat-summary' };

describe('repeat fixes', () => {
  it.each([
    ['no retry', undefined, [sum], [mean], [table]],
    ['data edit retry', edit, [sum, edit], [mean, edit], [table, edit]],
    ['choose retry', choose, [table, sum, choose], [table, mean, choose], [table]],
  ] as const)(
    'returns every call and undo label with %s',
    (_name, retry, sumCalls, meanCalls, tableCalls) => {
      expect(repeatFixes(error, retry)).toEqual([
        { label: 'Sum', calls: sumCalls, undoLabel: 'Sum repeated categories' },
        { label: 'Average', calls: meanCalls, undoLabel: 'Average repeated categories' },
        { label: 'Show a table', calls: tableCalls, undoLabel: 'Show a table' },
      ]);
    },
  );
});

it('shows a table after a refused Columns assignment without replaying it on the table', () => {
  const original = newProject(revenueSpec);
  const refused = applyOperation(
    original,
    { name: 'columns.set', input: { role: 'groupBy', columns: [] } },
    context,
  );
  expect(refused).toEqual({
    ok: false,
    reason: 'refused',
    message: '6 categories repeat. Sum them, average them, or show a table.',
  });
  const retry = {
    name: 'chartType.choose',
    input: {
      type: 'line',
      assignment: { ...readAssignment(original.spec, original.recipe), groupBy: [] },
    },
  } satisfies TypedOperationCall;
  const fix = repeatFixes(new RepeatedObservationsError(6, ['year'], 'revenue'), retry)[2];
  expect(fix).toEqual({
    label: 'Show a table',
    undoLabel: 'Show a table',
    calls: [{ name: 'chartType.choose', input: { type: 'table' } }],
  });
  const applied = applyOperations(original, fix.calls, context, fix.undoLabel);
  if (!applied.ok) throw new Error(applied.message);
  expect(applied.label).toBe('Show a table');
  expect(applied.project.chartType).toBe('table');
  expect(applied.project.spec.data).toEqual(original.source);
  expectTypeOf<
    Extract<
      Parameters<typeof repeatFixes>[1],
      { name: 'columns.set' | 'columns.setSmallMultiples' }
    >
  >().toBeNever();
});

it('propagates an authored transform failure instead of reporting no repeats', () => {
  // The gallery would replace the authored transform or encoding under test.
  const spec: ChartSpec = {
    mark: 'line',
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
    // CSV would turn these cell values into strings.
    data: [{ year: '2024', raw: { toString: 0 } }],
    transform: [{ calculate: { field: 'raw', op: 'abs' }, as: 'value' }],
  };
  expect(() => repeatedObservations(spec)).toThrow(TypeError);
});

it.each([
  {
    name: 'Range with a required End column',
    csv: dataTable([
      { region: 'West', low: '1', high: '5' },
      { region: 'West', low: '2', high: '6' },
      { region: 'East', low: '3', high: '7' },
    ]).csv,
    input: { type: 'range', assignment: { labels: ['region'], values: ['low'], end: ['high'] } },
  },
  {
    name: 'Line with stacked Values and repeated years',
    csv: dataTable([
      { year: '2023', region: 'West', Apple: '1', Microsoft: '5' },
      { year: '2023', region: 'East', Apple: '2', Microsoft: '6' },
      { year: '2024', region: 'North', Apple: '3', Microsoft: '7' },
    ]).csv,
    input: { type: 'line', assignment: { labels: ['year'], values: ['Apple', 'Microsoft'] } },
  },
] satisfies {
  name: string;
  csv: string;
  input: Extract<RepeatRetry, { name: 'chartType.choose' }>['input'];
}[])('offers only Show a table for $name', ({ csv, input }) => {
  const project = newChartFromText(csv);
  const before = structuredClone(project);
  const retry = { name: 'chartType.choose', input } satisfies RepeatRetry;
  const refused = applyOperation(project, retry, context);
  expect(refused.ok).toBe(false);
  if (refused.ok) throw new Error('Expected repeated categories');
  const error = repeatsCause(refused.cause);
  if (!error) throw new Error(refused.message);
  expect(availableRepeatFixes(project, error, retry)).toEqual([
    {
      label: 'Show a table',
      undoLabel: 'Show a table',
      calls: [{ name: 'chartType.choose', input: { type: 'table' } }],
    },
  ]);
  expect(project).toEqual(before);
});

it('offers all three working fixes for a revenue Line to Bar choice without changing the project', () => {
  const csv = [
    'year,company,revenue',
    ...revenueSpec.data.map(({ year, company, revenue }) => `${year},${company},${revenue}`),
  ].join('\n');
  const table = newChartFromText(csv);
  const line = applyOperation(
    table,
    { name: 'chartType.choose', input: { type: 'line' } },
    context,
  );
  if (!line.ok) throw new Error(line.message);
  const before = structuredClone(line.project);
  const retry = { name: 'chartType.choose', input: { type: 'bar' } } as const;
  const refused = applyOperation(line.project, retry, context);
  expect(refused.ok).toBe(false);
  if (refused.ok) throw new Error('Expected repeated categories');
  const error = repeatsCause(refused.cause);
  if (!error) throw new Error(refused.message);
  const fixes = availableRepeatFixes(line.project, error, retry);
  expect(fixes).toEqual(repeatFixes(error, retry));
  expect(fixes.map(({ label }) => label)).toEqual(['Sum', 'Average', 'Show a table']);
  for (const fix of fixes) {
    expect(applyOperations(line.project, fix.calls, context, fix.undoLabel).ok).toBe(true);
  }
  expect(line.project).toEqual(before);
});

it('offers to read a numeric year before summing a saved series table', () => {
  const project = tableProject(
    importedFromResult({
      columns: ['year', 'series', 'life'],
      rows: [
        [2019, 'Japan', 84],
        [2020, 'Japan', 85],
        [2019, 'Brazil', 75],
        [2020, 'Brazil', 76],
      ],
    }),
  );
  const retry = { name: 'chartType.choose', input: { type: 'line' } } as const;
  const refused = applyOperation(project, retry, context);
  const repeated = !refused.ok && repeatsCause(refused.cause);
  if (!repeated) throw new Error('Expected a repeat refusal');
  const fixes = availableRepeatFixes(project, repeated, retry);
  expect(fixes.map((fix) => fix.label)).toEqual([
    'Read year as a date',
    'Sum',
    'Average',
    'Show a table',
  ]);
  expect(suggestChartTypes(profileColumns(project.spec), undefined, project.source)).toEqual([
    'line',
    'area',
    'column',
  ]);
  const [fix] = fixes;
  const applied = applyOperations(project, fix.calls, context, fix.undoLabel);
  if (!applied.ok) throw new Error(applied.message);
  expect(applied.label).toBe('Read year as a date and choose Line');
  expect(applied.project.chartType).toBe('line');
  expect(applied.project.recipe).toEqual([]);
  expect(applied.project.spec.data.map(({ year, series, life }) => [year, series, life])).toEqual([
    ['2019', 'Japan', 84],
    ['2020', 'Japan', 85],
    ['2019', 'Brazil', 75],
    ['2020', 'Brazil', 76],
  ]);
});
