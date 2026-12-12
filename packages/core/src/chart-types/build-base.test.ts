/** Shared build behavior without depending on unfinished chart families. */

import { type ChartSpec, clarity, type TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { CompositionError } from '../composition';
import {
  chartBase,
  keyEncoding,
  requireRole,
  roleChannel,
  roleField,
  rowKeyOf,
} from './build-base';
import { chartTypeDef } from './registry';

// The gallery would replace the authored transform or encoding under test.
const spec = {
  mark: 'bar',
  data: dataTable([{ id: 'west', region: 'West', amount: 12 }]).rows,
  fields: { id: { type: 'text', role: 'identity' } },
  encoding: {
    x: { field: 'amount', type: 'quantitative', format: ',.0f', axis: { title: 'Revenue' } },
    y: { field: 'region', type: 'nominal' },
    key: { field: 'chartKey', type: 'nominal' },
  },
  transform: [{ filter: { field: 'amount', gt: 0 } }],
  chrome: { title: 'Western revenue' },
  theme: clarity,
  animation: false,
  watermark: false,
} satisfies ChartSpec;
// Keep these authored columns and their settings when reading the table.
const table: TableSpec = {
  type: 'table',
  data: spec.data,
  fields: spec.fields,
  rowKey: 'tableKey',
  columns: [{ key: 'region' }, { key: 'amount' }],
};

describe('shared chart builds', () => {
  it('keeps compose settings and authored transforms with responsive defaults', () => {
    expect(chartBase(spec)).toEqual({
      data: spec.data,
      fields: spec.fields,
      chrome: spec.chrome,
      theme: spec.theme,
      watermark: false,
      animation: false,
      transform: spec.transform,
      responsive: { preserveEnd: true, labelSummary: true },
    });
    expect(chartBase(table)).toEqual({
      data: table.data,
      fields: table.fields,
      chrome: undefined,
      theme: undefined,
      watermark: undefined,
      animation: undefined,
      responsive: { preserveEnd: true, labelSummary: true },
    });
  });

  it('reads the first role column and leaves empty roles unassigned', () => {
    expect([
      roleField({ values: ['amount', 'other'] }, 'values'),
      roleField({ values: [] }, 'values'),
      roleField({}, 'values'),
    ]).toEqual(['amount', undefined, undefined]);
  });

  it('requires an available role field with actionable refusal sentences', () => {
    const def = chartTypeDef('stacked-bar');
    if (!def) throw new Error('Missing stacked-bar definition.');
    expect(requireRole(def, spec, { values: ['amount'] }, 'values')).toBe('amount');
    expect(() => requireRole(def, spec, {}, 'groupBy')).toThrow(
      new CompositionError('Stacked bar charts need Group by.'),
    );
    expect(() => requireRole(def, spec, { values: ['missing'] }, 'values')).toThrow(
      new CompositionError('missing is not in the data.'),
    );
  });

  it('finds role fields produced by authored transforms', () => {
    const transformed: ChartSpec = {
      ...spec,
      transform: [
        { aggregate: [{ op: 'mean', field: 'amount', as: 'average' }], groupby: ['region'] },
      ],
    };
    const def = chartTypeDef('bar');
    if (!def) throw new Error('Missing bar definition.');
    expect(requireRole(def, transformed, { values: ['average'] }, 'values')).toBe('average');
    expect(roleChannel(transformed, 'average')).toEqual({ field: 'average', type: 'quantitative' });
  });

  it('preserves a previous channel and infers a field with no previous channel', () => {
    expect(roleChannel(spec, 'amount')).toEqual(spec.encoding.x);
    expect(roleChannel(table, 'region')).toEqual({ field: 'region', type: 'nominal' });
  });

  it('ignores a field-only description when finding the previous role channel', () => {
    const described: ChartSpec = {
      ...spec,
      encoding: { description: { field: 'amount' }, ...spec.encoding },
    };
    expect(roleChannel(described, 'amount')).toEqual(spec.encoding.x);
  });

  it('keeps a temporal axis channel when the row key uses the same field first', () => {
    // Inference needs the original channels before the gallery assigns fields.
    const dated: ChartSpec = {
      ...spec,
      mark: 'line',
      data: dataTable([{ date: '2026-01-01', amount: 12 }]).rows,
      encoding: {
        key: { field: 'date', type: 'nominal' },
        x: { field: 'date', type: 'temporal', format: '%Y', axis: { title: 'Year' } },
        y: { field: 'amount', type: 'quantitative' },
      },
    };
    expect(roleChannel(dated, 'date')).toEqual(dated.encoding.x);
    expect(keyEncoding(dated)).toEqual({ key: { field: 'date', type: 'nominal' } });
  });

  it('preserves the chart key, table row key and identity fallback in priority order', () => {
    const identityOnly: TableSpec = { ...table, rowKey: undefined };
    expect([rowKeyOf(spec), rowKeyOf(table), rowKeyOf(identityOnly)]).toEqual([
      'chartKey',
      'tableKey',
      'id',
    ]);
    expect([keyEncoding(spec), keyEncoding(table), keyEncoding(identityOnly)]).toEqual([
      { key: { field: 'chartKey', type: 'nominal' } },
      { key: { field: 'tableKey', type: 'nominal' } },
      { key: { field: 'id', type: 'nominal' } },
    ]);
  });

  it('leaves the key absent when the document has no row identity', () => {
    const unkeyed: TableSpec = { ...table, fields: undefined, rowKey: undefined };
    expect(rowKeyOf(unkeyed)).toBeUndefined();
    expect(keyEncoding(unkeyed)).toEqual({});
  });
});
