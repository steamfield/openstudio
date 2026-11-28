import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type Composition, compositionNames } from './composition';
import { chartOf, mapOf, type SupportedSpec, tableOf } from './spec-kind';

/**
 * What kind of chart a spec is: the composition it is drawn as, a map, or a
 * custom chart that matches none of the editor's types. Pure.
 */

/** A chart type the project records: a composition, `map`, or `custom` for anything else. */
export type ChartTypeId = Composition | 'map' | 'custom';

/** Each chart type's name as the library and notices show it. */
export const CHART_TYPE_LABELS: Readonly<Record<ChartTypeId, string>> = {
  bar: 'Bar chart',
  line: 'Line chart',
  area: 'Area chart',
  point: 'Scatter plot',
  lollipop: 'Lollipop chart',
  range: 'Range chart',
  histogram: 'Histogram',
  table: 'Table',
  map: 'Map',
  custom: 'Custom chart',
};

const POINT_MARKS: ReadonlySet<string> = new Set(['point', 'circle', 'beeswarm']);

/** A chart's mark name, whether written as a string or as `{ type }`. */
export function markOf(chart: ChartSpec): string {
  return typeof chart.mark === 'string' ? chart.mark : chart.mark.type;
}

/**
 * The composition `spec` is drawn as: a chart's mark (string or `{ type }`) when
 * it is a composition, with beeswarm, circle and point all `point`; `table` for
 * a table; null for a map or any other mark.
 */
export function compositionOf(spec: SupportedSpec): Composition | null {
  if (tableOf(spec)) return 'table';
  const chart = chartOf(spec);
  if (!chart) return null;
  const mark = markOf(chart);
  if (POINT_MARKS.has(mark)) return 'point';
  return mark in compositionNames ? (mark as Composition) : null;
}

/** The chart type `spec` is: its composition, `map` for a map, else `custom`. */
export function deriveChartType(spec: SupportedSpec): ChartTypeId {
  if (mapOf(spec)) return 'map';
  return compositionOf(spec) ?? 'custom';
}
