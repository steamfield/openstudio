/** Maps authored chart settings to the option names shown in Refine. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { markOf } from '../../../core/chart-type';
import type {
  AreaComparisonChoice,
  CategoryOrderChoice,
  DataLabelsChoice,
  EndpointLabelsChoice,
  ZeroBaselineChoice,
} from '../../../core/refine/readers';
import type { SelectOption } from '../../../ui';

/** Automatic, Shown, "Hidden · use legend". */
export const ENDPOINT_LABEL_OPTIONS: readonly SelectOption<EndpointLabelsChoice>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'on', label: 'Shown' },
  { value: 'off', label: 'Hidden · use legend' },
];
/** Automatic, Hidden, "All values", Endpoints. */
export const DATA_LABEL_OPTIONS: readonly SelectOption<DataLabelsChoice>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'none', label: 'Hidden' },
  { value: 'all', label: 'All values' },
  { value: 'endpoints', label: 'Endpoints' },
];
/** "Automatic for this chart", "Include zero", "Fit the observations". */
export const ZERO_BASELINE_OPTIONS: readonly SelectOption<ZeroBaselineChoice>[] = [
  { value: 'auto', label: 'Automatic for this chart' },
  { value: 'true', label: 'Include zero' },
  { value: 'false', label: 'Fit the observations' },
];
/** "Source order", Ascending, Descending; then "Authored custom order (retained)", disabled. */
export const CATEGORY_ORDER_OPTIONS: readonly SelectOption<CategoryOrderChoice>[] = [
  { value: 'source', label: 'Source order' },
  { value: 'ascending', label: 'Ascending' },
  { value: 'descending', label: 'Descending' },
  { value: 'custom', label: 'Authored custom order (retained)', isDisabled: true },
];
/** "Stacked totals", "Share of total", "Overlapping series". */
export const AREA_COMPARISON_OPTIONS: readonly SelectOption<AreaComparisonChoice>[] = [
  { value: 'zero', label: 'Stacked totals' },
  { value: 'normalize', label: 'Share of total' },
  { value: 'overlap', label: 'Overlapping series' },
];

const MARK_TITLES: Record<string, string> = {
  bar: 'Bars',
  line: 'Lines',
  area: 'Areas',
  point: 'Points',
  lollipop: 'Lollipops',
  range: 'Intervals',
  histogram: 'Histogram',
  arc: 'Slices',
};

/**
 * The mark section's title: Bars, Lines, Areas, Points, Lollipops, Intervals,
 * Histogram or Slices for bar, line, area, point, lollipop, range, histogram and
 * arc (a mark may be a string or `{ type }`); "Marks" for anything else.
 */
export function markSectionTitle(chart: ChartSpec): string {
  return MARK_TITLES[markOf(chart)] ?? 'Marks';
}
