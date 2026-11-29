/** Which "Show as" options a table column's values support, and the reason for each one that does not. */

import type { TableSpec } from '@opendata-ai/openchart-core';

/** Every way a column's cells can be drawn, in the order "Show as" lists them. */
export const CELL_VISUALIZATIONS = [
  'plain',
  'bar',
  'heatmap',
  'delta',
  'sparkline',
  'image',
  'flag',
  'category',
] as const;

/** How a column's cells are drawn; ids are operation input, labels are UI. */
export type CellVisualization = (typeof CELL_VISUALIZATIONS)[number];

/** Whether one option fits a column: a refusal sentence and a short hint when it does not. */
export type CellFit = { fits: true } | { fits: false; reason: string; hint: string };

/** At most this many values for Colored category: the categorical color count of `resolveTheme(spec.theme)`. */
export function categoryLimit(spec: TableSpec): number {
  void spec;
  throw new Error('not implemented');
}

/**
 * A fit or a reason for every option, in CELL_VISUALIZATIONS order, for the column at `columnIndex`.
 * @throws {RangeError} When `columnIndex` is not an index of `spec.columns`.
 */
export function cellVisualizationFit(
  spec: TableSpec,
  columnIndex: number,
): Record<CellVisualization, CellFit> {
  void spec;
  void columnIndex;
  throw new Error('not implemented');
}
