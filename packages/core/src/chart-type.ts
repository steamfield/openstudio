/** Identifies chart types through the gallery registry's decision table. */
import { deriveType } from './chart-types/derive';
import type { GalleryTypeId } from './chart-types/types';
import type { SupportedSpec } from './spec-kind';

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
  'election-donut': 'Election donut chart',
  line: 'Line chart',
  area: 'Area chart',
  point: 'Scatter plot',
  lollipop: 'Lollipop chart',
  range: 'Range chart',
  histogram: 'Histogram',
  table: 'Table',
  choropleth: 'Choropleth map',
  symbolMap: 'Symbol map',
  map: 'Map',
  custom: 'Custom chart',
};

export { markOf } from './chart-types/shape';

/**
 * Derives the gallery type, map, or custom from the spec's shape.
 * @throws Never.
 */
export function deriveChartType(spec: SupportedSpec): ChartTypeId {
  return deriveType(spec);
}
