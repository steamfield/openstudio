import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { SelectOption } from '../../../ui';

/**
 * Lane d. The getters and setters behind table and map Refine, and the map's
 * join report. Pure: ports the value logic of TableMapControls.tsx:8-301.
 * Option lists are declared with their final types; lane d fills them with the
 * labels in each JSDoc, which keep the prototype's wording.
 */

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

/** Values '0' ("All rows"), '5', '10', '25', '50', each labelled by its count. */
export const ROWS_PER_PAGE_OPTIONS: readonly SelectOption<string>[] = [];
/** priority "Priority columns + details", cards "Cards", scroll "Horizontal scroll". */
export const PHONE_LAYOUT_OPTIONS: readonly SelectOption<NonNullable<TableSpec['mobileLayout']>>[] =
  [];
/** '1' "Essential · always visible", '2' Supporting, '3' "Secondary · details". */
export const PRIORITY_OPTIONS: readonly SelectOption<'1' | '2' | '3'>[] = [];
/** plain Text, bar "Inline bar", heatmap Heatmap, delta "Change chip". */
export const CELL_VISUALIZATION_OPTIONS: readonly SelectOption<CellVisualization>[] = [];
/** NONE "Authored / automatic", then one option per `SEQUENTIAL_PALETTES` name. */
export const MAP_PALETTE_OPTIONS: readonly SelectOption<string>[] = [];

/** The "Rows per page" value: `{pageSize}` gives its size, `true` '25', anything else '0'. */
export function rowsPerPage(spec: TableSpec): string {
  void spec;
  throw new Error('not implemented');
}

/** `spec` paginated by `value`: '0' writes `pagination: false`, else `{ pageSize }`. */
export function withRowsPerPage(spec: TableSpec, value: string): TableSpec {
  void spec;
  void value;
  throw new Error('not implemented');
}

/** The column's cell visualization: bar, then heatmap, then delta, else plain. */
export function cellVisualization(column: TableColumn): CellVisualization {
  void column;
  throw new Error('not implemented');
}

/**
 * `column` drawn as `value`, clearing bar, heatmap, delta, sparkline, image, flag
 * and categoryColors first (TableMapControls.tsx:119-128).
 */
export function withCellVisualization(column: TableColumn, value: CellVisualization): TableColumn {
  void column;
  void value;
  throw new Error('not implemented');
}

/** The column's "Mobile priority": its own, else 1 for the first column and 2 for the rest. */
export function columnPriority(column: TableColumn, index: number): 1 | 2 | 3 {
  void column;
  void index;
  throw new Error('not implemented');
}

/** `spec` with the column at `index` swapped with the one before it; index 0 is unchanged. */
export function moveColumnEarlier(spec: TableSpec, index: number): TableSpec {
  void spec;
  void index;
  throw new Error('not implemented');
}

/** The join report for `spec`, compiled at 640 by 360 with warnings collected, not logged. */
export function joinReport(spec: GeoMapSpec): JoinReport {
  void spec;
  throw new Error('not implemented');
}
