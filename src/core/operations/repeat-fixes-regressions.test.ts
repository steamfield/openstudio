/** Recovery sequences that must survive each operation's validation. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, expectTypeOf, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { readAssignment } from '../chart-types/assign';
import { RepeatedObservationsError, repeatedObservations } from '../composition';
import { newChartFromText } from '../new-chart';
import { newProject } from '../project';
import { applyOperation, applyOperations } from './apply';
import type { TypedOperationCall } from './registry';
import { availableRepeatFixes, type RepeatRetry, repeatFixes, repeatsCause } from './repeat-fixes';

const context = { now: () => 0, newId: () => 'repeat-summary' };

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
  const spec: ChartSpec = {
    mark: 'line',
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
    data: [{ year: '2024', raw: { toString: 0 } }],
    transform: [{ calculate: { field: 'raw', op: 'abs' }, as: 'value' }],
  };
  expect(() => repeatedObservations(spec)).toThrow(TypeError);
});

it.each([
  {
    name: 'Range with a required End column',
    csv: 'region,low,high\nWest,1,5\nWest,2,6\nEast,3,7',
    input: { type: 'range', assignment: { labels: ['region'], values: ['low'], end: ['high'] } },
  },
  {
    name: 'Line with stacked Values and repeated years',
    csv: 'year,region,Apple,Microsoft\n2023,West,1,5\n2023,East,2,6\n2024,North,3,7',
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
