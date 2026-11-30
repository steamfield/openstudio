/** Recovery sequences that must survive each operation's validation. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, expectTypeOf, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { readAssignment } from '../chart-types/assign';
import { RepeatedObservationsError, repeatedObservations } from '../composition';
import { newProject } from '../project';
import { applyOperation, applyOperations } from './apply';
import type { TypedOperationCall } from './registry';
import { repeatFixes } from './repeat-fixes';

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
