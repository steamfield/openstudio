/** Maps authored chart settings to the option names shown in Refine. */

import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { markOf } from '../../../core/chart-type';
import type {
  withAreaComparison,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../../../core/operations/refine-chart-spec';
import type { SelectOption } from '../../../ui';

/**
 * Chart editing functions shared with operation tests.
 * @throws {OperationRefusedError} From checkedEncoding when the new roles cannot draw the observations.
 */
export {
  checkedEncoding,
  withAreaComparison,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../../../core/operations/refine-chart-spec';

/** "Endpoint labels": automatic, shown, or hidden. */
export type EndpointLabelsChoice = Parameters<typeof withEndpointLabels>[1];
/** "Data labels": automatic, hidden, every value, or the endpoints. */
export type DataLabelsChoice = Parameters<typeof withDataLabels>[1];
/** "Zero baseline": automatic, include zero (`true`), or fit the observations (`false`). */
export type ZeroBaselineChoice = Parameters<typeof withZeroBaseline>[1];
/** A category order; `custom` is an authored order array, shown but not choosable. */
export type CategoryOrderChoice = Parameters<typeof withCategoryOrder>[1] | 'custom';
/** "Area comparison": stacked totals, share of total, or overlapping series. */
export type AreaComparisonChoice = Parameters<typeof withAreaComparison>[1];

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

/** The "Endpoint labels" choice: `false` or `{show:false}` is off, `true` or `{show:true}` on. */
export function endpointLabelsValue(chart: ChartSpec): EndpointLabelsChoice {
  const labels = chart.endpointLabels;
  if (labels === false || (typeof labels === 'object' && labels.show === false)) return 'off';
  if (labels === true || (typeof labels === 'object' && labels.show === true)) return 'on';
  return 'auto';
}

/** The "Data labels" choice: `false` is none, an object's `density`, else auto. */
export function dataLabelsValue(chart: ChartSpec): DataLabelsChoice {
  if (chart.labels === false) return 'none';
  if (typeof chart.labels === 'object') return chart.labels.density ?? 'auto';
  return 'auto';
}

/** The "Zero baseline" choice for a quantitative channel. */
export function zeroBaselineValue(channel: EncodingChannel): ZeroBaselineChoice {
  const zero = channel.scale?.zero;
  if (zero === undefined) return 'auto';
  return zero ? 'true' : 'false';
}

/** The category order of a nominal or ordinal channel; an order array reads `custom`. */
export function categoryOrderValue(channel: EncodingChannel): CategoryOrderChoice {
  if (channel.sort === 'ascending' || channel.sort === 'descending') return channel.sort;
  return channel.sort ? 'custom' : 'source';
}

/** The "Area comparison" choice: y's `stack` null or false is overlap, 'normalize' is share. */
export function areaComparisonValue(chart: ChartSpec): AreaComparisonChoice {
  const stack = chart.encoding.y?.stack;
  if (stack === null || stack === false) return 'overlap';
  return stack === 'normalize' ? 'normalize' : 'zero';
}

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
