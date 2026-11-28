import { type GeoMapSpec, SEQUENTIAL_PALETTES, type TableSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import type { SelectOption } from '../../../ui';
import { withNone } from '../../field-options';

/** One column of a table spec. */
export type TableColumn = TableSpec['columns'][number];

/** How a numeric column's cells are drawn. */
export type CellVisualization = 'plain' | 'bar' | 'heatmap' | 'delta';

/** What the join report says: the counts and the key warnings, or why the map did not compile. */
export type JoinReport =
  | { error: string }
  | {
      /** The map's data rows. */
      rows: number;
      /** The geographic shapes the map compiled. */
      features: number;
      /** The messages of the compile warnings whose code mentions KEYS or UNMATCHED. */
      warnings: string[];
    };

/** "All rows", then page sizes labelled by their count. */
export const ROWS_PER_PAGE_OPTIONS: readonly SelectOption<string>[] = [
  { value: '0', label: 'All rows' },
  ...['5', '10', '25', '50'].map((count) => ({ value: count, label: count })),
];
/** priority "Priority columns + details", cards "Cards", scroll "Horizontal scroll". */
export const PHONE_LAYOUT_OPTIONS: readonly SelectOption<NonNullable<TableSpec['mobileLayout']>>[] =
  [
    { value: 'priority', label: 'Priority columns + details' },
    { value: 'cards', label: 'Cards' },
    { value: 'scroll', label: 'Horizontal scroll' },
  ];
/** '1' "Essential · always visible", '2' Supporting, '3' "Secondary · details". */
export const PRIORITY_OPTIONS: readonly SelectOption<'1' | '2' | '3'>[] = [
  { value: '1', label: 'Essential · always visible' },
  { value: '2', label: 'Supporting' },
  { value: '3', label: 'Secondary · details' },
];
/** plain Text, bar "Inline bar", heatmap Heatmap, delta "Change chip". */
export const CELL_VISUALIZATION_OPTIONS: readonly SelectOption<CellVisualization>[] = [
  { value: 'plain', label: 'Text' },
  { value: 'bar', label: 'Inline bar' },
  { value: 'heatmap', label: 'Heatmap' },
  { value: 'delta', label: 'Change chip' },
];
/** NONE "Authored / automatic", then one option per `SEQUENTIAL_PALETTES` name. */
export const MAP_PALETTE_OPTIONS: readonly SelectOption<string>[] = withNone(
  Object.keys(SEQUENTIAL_PALETTES).map((name) => ({ value: name, label: name })),
  'Authored / automatic',
);

/** The "Rows per page" value: `{pageSize}` gives its size, `true` '25', anything else '0'. */
export function rowsPerPage(spec: TableSpec): string {
  const { pagination } = spec;
  if (typeof pagination === 'object') return String(pagination.pageSize);
  return pagination === true ? '25' : '0';
}

/** `spec` paginated by `value`: '0' writes `pagination: false`, else `{ pageSize }`. */
export function withRowsPerPage(spec: TableSpec, value: string): TableSpec {
  const pageSize = Number(value);
  return { ...spec, pagination: pageSize ? { pageSize } : false };
}

/** The column's cell visualization: bar, then heatmap, then delta, else plain. */
export function cellVisualization(column: TableColumn): CellVisualization {
  if (column.bar) return 'bar';
  if (column.heatmap) return 'heatmap';
  if (column.delta) return 'delta';
  return 'plain';
}

/**
 * `column` drawn as `value`, clearing bar, heatmap, delta, sparkline, image, flag
 * and categoryColors first.
 */
export function withCellVisualization(column: TableColumn, value: CellVisualization): TableColumn {
  return {
    ...column,
    bar: undefined,
    heatmap: undefined,
    delta: undefined,
    sparkline: undefined,
    image: undefined,
    flag: undefined,
    categoryColors: undefined,
    ...(value === 'plain' ? {} : { [value]: {} }),
  };
}

/** The column's "Mobile priority": its own, else 1 for the first column and 2 for the rest. */
export function columnPriority(column: TableColumn, index: number): 1 | 2 | 3 {
  return column.priority ?? (index === 0 ? 1 : 2);
}

/** `spec` with the column at `index` swapped with the one before it; index 0 is unchanged. */
export function moveColumnEarlier(spec: TableSpec, index: number): TableSpec {
  if (!spec.columns[index] || !spec.columns[index - 1]) return spec;
  const columns = [...spec.columns];
  [columns[index - 1], columns[index]] = [columns[index], columns[index - 1]];
  return { ...spec, columns };
}

/** The join report for `spec`, compiled at 640 by 360 with warnings collected, not logged. */
export function joinReport(spec: GeoMapSpec): JoinReport {
  try {
    const layout = compileGeoMap(spec, { width: 640, height: 360, onWarn: () => {} });
    const warnings = (layout.warnings ?? [])
      .filter((warning) => /KEYS|UNMATCHED/.test(warning.code))
      .map((warning) => warning.message);
    return { rows: spec.data.length, features: layout.features.length, warnings };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
