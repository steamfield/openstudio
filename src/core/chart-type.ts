/**
 * Identifies chart types and preserves document settings when applying a recommendation.
 */
import type { CompositionRecommendation } from '@opendata-ai/openchart-core';
import { markOf } from './chart-types/shape';
import type { GalleryTypeId } from './chart-types/types';
import {
  type Composition,
  type CompositionRoles,
  compose,
  compositionNames,
  defaultRoles,
  isComposition,
} from './composition';
import { chartOf, isSupported, mapOf, type SupportedSpec, tableOf } from './spec-kind';

/** A chart type the project records: a gallery type, map, or custom for anything else. */
export type ChartTypeId = GalleryTypeId | 'map' | 'custom';

/** Each chart type's name as the library and notices show it. */
export const CHART_TYPE_LABELS: Readonly<Record<ChartTypeId, string>> = {
  bar: 'Bar chart',
  'stacked-bar': 'Stacked bar chart',
  'grouped-bar': 'Grouped bar chart',
  'split-bars': 'Split bar chart',
  dot: 'Dot plot',
  column: 'Column chart',
  'stacked-column': 'Stacked column chart',
  'grouped-column': 'Grouped column chart',
  'stacked-area': 'Stacked area chart',
  pie: 'Pie chart',
  donut: 'Donut chart',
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

/** The names of the compositions in the Chart type gallery. */
export const TILE_NAMES: Readonly<Record<Composition, string>> = {
  ...compositionNames,
  range: 'Interval',
};

const POINT_MARKS: ReadonlySet<string> = new Set(['point', 'circle', 'beeswarm']);

export { markOf } from './chart-types/shape';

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
  return isComposition(mark) ? mark : null;
}

/** The chart type `spec` is: its composition, `map` for a map, else `custom`. */
export function deriveChartType(spec: SupportedSpec): ChartTypeId {
  if (mapOf(spec)) return 'map';
  return compositionOf(spec) ?? 'custom';
}

/**
 * Builds a composition when the chosen tile differs from the current type.
 * @throws {CompositionError} When the roles cannot make the composition.
 */
export function pickedSpec(
  spec: SupportedSpec,
  type: Composition,
  roles?: CompositionRoles,
  current: ChartTypeId | null = compositionOf(spec),
): SupportedSpec | null {
  return type === current ? null : compose(spec, type, roles ?? defaultRoles(spec));
}

/** Applies a supported recommendation's design while retaining the current document settings. */
export function suggestionSpec(
  spec: SupportedSpec,
  recommendation: CompositionRecommendation,
): SupportedSpec | null {
  const recommended = recommendation.spec;
  if (!isSupported(recommended)) return null;
  const chart = chartOf(spec);
  const rowKey = tableOf(spec)?.rowKey ?? chart?.encoding.key?.field;
  const transform = chart?.transform;
  const next = {
    ...recommended,
    data: spec.data,
    ...(transform ? { transform } : {}),
    fields: spec.fields,
    theme: spec.theme,
    chrome: spec.chrome,
    watermark: spec.watermark,
    animation: spec.animation,
  };
  if (!('type' in next) && rowKey) {
    next.encoding = { ...next.encoding, key: { field: rowKey, type: 'nominal' } };
  }
  return next;
}
