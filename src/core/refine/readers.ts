/** Reads authored settings for Refine controls. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import type {
  withAreaComparison,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../operations/refine-chart-spec';
/** "Endpoint labels": automatic, shown, or hidden. @throws Never. */
export type EndpointLabelsChoice = Parameters<typeof withEndpointLabels>[1];
/** "Data labels": automatic, hidden, every value, or the endpoints. @throws Never. */
export type DataLabelsChoice = Parameters<typeof withDataLabels>[1];
/** "Zero baseline": automatic, include zero (`true`), or fit the observations (`false`). @throws Never. */
export type ZeroBaselineChoice = Parameters<typeof withZeroBaseline>[1];
/** A category order; `custom` is an authored order array, shown but not choosable. @throws Never. */
export type CategoryOrderChoice = Parameters<typeof withCategoryOrder>[1] | 'custom';
/** "Area comparison": stacked totals, share of total, or overlapping series. @throws Never. */
export type AreaComparisonChoice = Parameters<typeof withAreaComparison>[1];

/** The "Endpoint labels" choice: `false` or `{show:false}` is off, `true` or `{show:true}` on. @throws Never. */
export function endpointLabelsValue(chart: ChartSpec): EndpointLabelsChoice {
  const labels = chart.endpointLabels;
  if (labels === false || (typeof labels === 'object' && labels.show === false)) return 'off';
  if (labels === true || (typeof labels === 'object' && labels.show === true)) return 'on';
  return 'auto';
}

/** The "Data labels" choice: `false` is none, an object's `density`, else auto. @throws Never. */
export function dataLabelsValue(chart: ChartSpec): DataLabelsChoice {
  if (chart.labels === false) return 'none';
  if (typeof chart.labels === 'object') return chart.labels.density ?? 'auto';
  return 'auto';
}

/** The "Zero baseline" choice for a quantitative channel. @throws Never. */
export function zeroBaselineValue(channel: EncodingChannel): ZeroBaselineChoice {
  const zero = channel.scale?.zero;
  if (zero === undefined) return 'auto';
  return zero ? 'true' : 'false';
}

/** The category order of a nominal or ordinal channel; an order array reads `custom`. @throws Never. */
export function categoryOrderValue(channel: EncodingChannel): CategoryOrderChoice {
  if (channel.sort === 'ascending' || channel.sort === 'descending') return channel.sort;
  return channel.sort ? 'custom' : 'source';
}

/** The "Area comparison" choice: y's `stack` null or false is overlap, 'normalize' is share. @throws Never. */
export function areaComparisonValue(chart: ChartSpec): AreaComparisonChoice {
  const stack = chart.encoding.y?.stack;
  if (stack === null || stack === false) return 'overlap';
  return stack === 'normalize' ? 'normalize' : 'zero';
}

/** Reads an axis title. @throws Never. */
export function axisTitleOf(channel: EncodingChannel): string {
  return typeof channel.axis === 'object' && channel.axis ? (channel.axis.title ?? '') : '';
}
/** Reads axis visibility. @throws Never. */
export function axisShownOf(channel: EncodingChannel): boolean {
  return channel.axis !== false && channel.axis !== null;
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function stackOf(_chart: ChartSpec): 'stacked' | 'grouped' | 'percent' {
  throw new Error('not implemented');
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function spacingOf(_chart: ChartSpec): number {
  throw new Error('not implemented');
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function lineWidthOf(_chart: ChartSpec, _series?: string): number {
  throw new Error('not implemented');
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function lineStyleOf(_chart: ChartSpec, _series: string): 'solid' | 'dashed' | 'dotted' {
  throw new Error('not implemented');
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function sortOf(
  _chart: ChartSpec,
  _axis: 'x' | 'y',
): { by: 'data' | 'value' | 'name' | 'manual'; descending: boolean; order?: string[] } {
  throw new Error('not implemented');
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function labelAffixesOf(_chart: ChartSpec): {
  format?: string;
  prefix?: string;
  suffix?: string;
} {
  throw new Error('not implemented');
}

/** Reads the authored Refine setting. @throws {Error} Until implemented. */
export function labelPlacementOf(_chart: ChartSpec): 'adaptive' | 'inside' | 'outside' {
  throw new Error('not implemented');
}
