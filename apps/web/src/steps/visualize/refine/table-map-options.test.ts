import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { moveColumnEarlier, withCellVisualization } from '@openstudio/core/operations/refine-table';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it } from 'vitest';
import {
  CELL_VISUALIZATION_OPTIONS,
  cellVisualization,
  columnPriority,
  joinReport,
  PHONE_LAYOUT_OPTIONS,
  PRIORITY_OPTIONS,
  ROWS_PER_PAGE_OPTIONS,
  rowsPerPage,
  type TableColumn,
  withRowsPerPage,
} from './table-map-options';

function sample<T>(id: string): T {
  const found = referencePatterns.find((item) => item.id === id);
  if (!found) throw new Error(`No sample ${id}`);
  return found.spec as T;
}

const table = tableSpec([{ ticker: 'ABC', name: 'Acme', price: 12, change: 0.2 }]);
// The authored world sample pins the 177-shape join and its unmatched-key warnings.
const map = sample<GeoMapSpec>('map');

describe('table options', () => {
  it('lists the choices in the prototype wording', () => {
    expect(ROWS_PER_PAGE_OPTIONS.map((option) => option.label)).toEqual([
      'All rows',
      '5',
      '10',
      '25',
      '50',
    ]);
    expect(PHONE_LAYOUT_OPTIONS.map((option) => option.value)).toEqual([
      'priority',
      'cards',
      'scroll',
    ]);
    expect(PRIORITY_OPTIONS.map((option) => option.label)).toEqual([
      'Essential · always visible',
      'Supporting',
      'Secondary · details',
    ]);
    expect(CELL_VISUALIZATION_OPTIONS.map((option) => option.label)).toEqual([
      'Text',
      'Bar',
      'Heatmap',
      'Change',
      'Sparkline',
      'Image',
      'Flag',
      'Colored category',
    ]);
  });

  it('reads rows per page from the pagination setting', () => {
    expect(rowsPerPage({ ...table, pagination: true })).toBe('25');
    expect(rowsPerPage({ ...table, pagination: false })).toBe('0');
    expect(rowsPerPage({ ...table, pagination: { pageSize: 10 } })).toBe('10');
    expect(rowsPerPage({ ...table, pagination: undefined })).toBe('0');
  });

  it('writes all rows as no pagination and a count as its page size', () => {
    expect(withRowsPerPage(table, '0').pagination).toBe(false);
    expect(withRowsPerPage(table, '50').pagination).toEqual({ pageSize: 50 });
  });

  it('draws a cell one way at a time', () => {
    const column: TableColumn = {
      key: 'price',
      delta: true,
      sparkline: { type: 'line' },
      categoryColors: { up: '#0f766e' },
    } as TableColumn;
    expect(cellVisualization(column)).toBe('sparkline');
    const barred = withCellVisualization(column, 'bar');
    expect(cellVisualization(barred)).toBe('bar');
    expect(barred.delta).toBeUndefined();
    expect(barred.sparkline).toBeUndefined();
    expect(barred.categoryColors).toBeUndefined();
    const plain = withCellVisualization(barred, 'plain');
    expect(cellVisualization(plain)).toBe('plain');
    expect(plain.bar).toBeUndefined();
    expect(plain.key).toBe('price');
  });

  it('defaults the first column to essential and the rest to supporting', () => {
    expect(columnPriority({ key: 'ticker' }, 0)).toBe(1);
    expect(columnPriority({ key: 'name' }, 3)).toBe(2);
    expect(columnPriority({ key: 'name', priority: 3 }, 0)).toBe(3);
  });

  it('swaps a column with the one before it', () => {
    const keys = (spec: TableSpec) => spec.columns.map((column) => column.key);
    const moved = moveColumnEarlier(table, 2);
    expect(keys(moved).slice(0, 3)).toEqual([keys(table)[0], keys(table)[2], keys(table)[1]]);
    expect(keys(moved).slice(3)).toEqual(keys(table).slice(3));
    expect(keys(moveColumnEarlier(table, 0))).toEqual(keys(table));
  });
});

describe('map join report', () => {
  it('counts rows and shapes and keeps the key warnings', () => {
    const report = joinReport({ ...map, data: [...map.data, { id: 'ZZZ', gdp: 1 }] });
    if ('error' in report) throw new Error(report.error);
    expect(report.rows).toBe(map.data.length + 1);
    expect(report.features).toBe(177);
    expect(report.warnings).toHaveLength(2);
    expect(report.warnings[0]).toMatch(/^1 data row\(s\) matched no geo feature/);
  });

  it('names missing keys when the identifier field is wrong', () => {
    const report = joinReport({
      ...map,
      encoding: { ...map.encoding, key: { field: 'nope', type: 'nominal' } },
    });
    expect('warnings' in report && report.warnings[0]).toBe('30 data row(s) have no map key.');
  });

  it('drops the row-join warnings of a symbol map, which keys its rows only because the engine needs a key', () => {
    const { color: _color, ...uncolored } = map.encoding;
    const data = [...map.data, { id: 'ZZZ', gdp: 1 }];
    const symbols = {
      ...map,
      data,
      encoding: uncolored,
      points: {
        data: [{ lon: 2, lat: 48 }],
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
      },
    } as GeoMapSpec;
    const choropleth = joinReport({ ...map, data });
    expect('warnings' in choropleth && choropleth.warnings).toHaveLength(2);
    const report = joinReport(symbols);
    expect('warnings' in report && report.warnings).toEqual([]);
  });

  it('leaves the spec it reports on unchanged', () => {
    const spec = structuredClone(map);
    spec.data.push({ id: 'ZZZ', gdp: 1 });
    const before = structuredClone(spec);
    joinReport(spec);
    expect(spec).toEqual(before);
  });

  it('reports why a map did not compile', () => {
    const broken = {
      ...map,
      geo: {
        ...map.geo,
        features: {
          type: 'Topology',
          objects: {
            countries: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
            },
          },
          arcs: [
            [
              [0, 0],
              [1, 0],
              [0, 1],
              [0, 0],
            ],
          ],
        },
        objectKey: 'missing',
      },
    };
    const report = joinReport(broken as GeoMapSpec);
    expect('error' in report && report.error).toBe(
      'Geographic object "missing" is missing from the topology.',
    );
  });
});
