/** Table and map Refine options, selected values and the map join report. */

import { type GeoMapSpec, SEQUENTIAL_PALETTES, type TableSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { messageOf } from '../../../core/errors';
import {
  type CellVisualization,
  withRowsPerPage as paginate,
  type TableColumn,
} from '../../../core/operations/refine-table';
import type { SelectOption } from '../../../ui';
import { withNone } from '../../field-options';

/** Table column types and spec edits used by the options. */
export {
  type CellVisualization,
  moveColumnEarlier,
  type TableColumn,
  withCellVisualization,
} from '../../../core/operations/refine-table';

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
/** The "Show as" labels in CELL_VISUALIZATIONS order: Text, Bar, Heatmap, Change, Sparkline, Image, Flag, Colored category. */
export const CELL_VISUALIZATION_OPTIONS: readonly SelectOption<CellVisualization>[] = [
  { value: 'plain', label: 'Text' },
  { value: 'bar', label: 'Bar' },
  { value: 'heatmap', label: 'Heatmap' },
  { value: 'delta', label: 'Change' },
  { value: 'sparkline', label: 'Sparkline' },
  { value: 'image', label: 'Image' },
  { value: 'flag', label: 'Flag' },
  { value: 'category', label: 'Colored category' },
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
  return paginate(spec, Number(value));
}

/**
 * The column's cell visualization in the engine's precedence, the one it draws when several are
 * set: sparkline, bar, delta, heatmap, image, flag, categoryColors, else plain.
 */
export function cellVisualization(column: TableColumn): CellVisualization {
  if (column.sparkline) return 'sparkline';
  if (column.bar) return 'bar';
  if (column.delta) return 'delta';
  if (column.heatmap) return 'heatmap';
  if (column.image) return 'image';
  if (column.flag) return 'flag';
  if (column.categoryColors) return 'category';
  return 'plain';
}

/** The column's "Mobile priority": its own, else 1 for the first column and 2 for the rest. */
export function columnPriority(column: TableColumn, index: number): 1 | 2 | 3 {
  return column.priority ?? (index === 0 ? 1 : 2);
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
    return { error: messageOf(error) };
  }
}
