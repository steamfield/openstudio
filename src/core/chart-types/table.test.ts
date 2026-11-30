import { type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import { compileTable, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { tableOf } from '../spec-kind';
import { deriveType } from './derive';
import { tableBehaviors } from './table';

const spec = {
  mark: 'line',
  data: [
    { id: 'a', region: 'North', value: 12 },
    { id: 'b', region: 'South', value: 20 },
  ],
  fields: { id: { type: 'text', role: 'identity' } },
  encoding: {
    x: { field: 'region', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
    key: { field: 'id', type: 'nominal' },
  },
  chrome: { title: 'Observations' },
  theme: clarity,
  animation: false,
  watermark: false,
} satisfies ChartSpec;

describe('Tables and maps', () => {
  it('Table builds like composeTable, validates, compiles and derives', () => {
    const built = tableBehaviors.table.build(spec, {});
    expect(built).toEqual({
      type: 'table',
      data: spec.data,
      fields: spec.fields,
      chrome: spec.chrome,
      theme: spec.theme,
      watermark: spec.watermark,
      animation: spec.animation,
      rowKey: 'id',
      mobileLayout: 'priority',
      search: true,
      pagination: { pageSize: 10 },
      columns: [
        { key: 'region', label: 'region', sortable: true, priority: 1 },
        { key: 'value', label: 'value', sortable: true, priority: 1 },
      ],
    });
    const table = tableOf(built);
    expect(table).toBeDefined();
    if (!table) throw new Error('Expected a table');
    expect(table.columns).toEqual([
      { key: 'region', label: 'region', sortable: true, priority: 1 },
      { key: 'value', label: 'value', sortable: true, priority: 1 },
    ]);
    expect(table.rowKey).toBe('id');
    expect(validateSpec(table).errors).toEqual([]);
    expect(compileTable(table, { width: 640, height: 480, onWarn: () => {} }).rows).toHaveLength(2);
    expect(deriveType(table)).toBe('table');
  });
  it('Table preserves a table row key and gives later columns lower priority', () => {
    const input = {
      type: 'table' as const,
      data: [{ a: 'one', b: 2, c: 3 }],
      rowKey: 'a',
      columns: [],
    };
    const table = tableOf(tableBehaviors.table.build(input, {}));
    expect(table?.rowKey).toBe('a');
    expect(table?.columns.map((column) => column.priority)).toEqual([1, 1, 2]);
  });
});
