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

/** Reads stack mode on the value axis. @throws Never. */
export function stackOf(chart: ChartSpec): 'stacked' | 'grouped' | 'percent' {
  const axis =
    chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
      ? 'x'
      : 'y';
  const stack = chart.encoding[axis]?.stack;
  return stack === 'normalize'
    ? 'percent'
    : stack === null || stack === false
      ? 'grouped'
      : 'stacked';
}

/** Reads category spacing as a rounded percentage. @throws Never. */
export function spacingOf(chart: ChartSpec): number {
  const axis =
    chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
      ? 'y'
      : 'x';
  const channel = chart.encoding[axis];
  const scale = channel?.scale;
  const padding =
    channel?.type === 'temporal' ? scale?.padding : (scale?.paddingInner ?? scale?.padding);
  return Math.round((padding ?? 0.2) * 100);
}

/** Reads the series width with mark and engine defaults as fallbacks. @throws Never. */
export function lineWidthOf(chart: ChartSpec, series?: string): number {
  return (
    (series !== undefined ? chart.seriesStyles?.[series]?.strokeWidth : undefined) ??
    (typeof chart.mark === 'object' ? chart.mark.strokeWidth : undefined) ??
    2
  );
}

/** Reads a series dash style, defaulting to solid. @throws Never. */
export function lineStyleOf(chart: ChartSpec, series: string): 'solid' | 'dashed' | 'dotted' {
  return chart.seriesStyles?.[series]?.lineStyle ?? 'solid';
}

/** Reads data, value, name or manual ordering on an axis. @throws Never. */
export function sortOf(
  chart: ChartSpec,
  axis: 'x' | 'y',
): { by: 'data' | 'value' | 'name' | 'manual'; descending: boolean; order?: string[] } {
  const sort = chart.encoding[axis]?.sort;
  if (Array.isArray(sort)) return { by: 'manual', descending: false, order: sort.map(String) };
  if (sort === 'x' || sort === 'y' || sort === '-x' || sort === '-y')
    return { by: 'value', descending: sort.startsWith('-') };
  if (sort === 'ascending' || sort === 'descending')
    return { by: 'name', descending: sort === 'descending' };
  return { by: 'data', descending: false };
}

/** Reads authored label formatting fields. @throws Never. */
export function labelAffixesOf(chart: ChartSpec): {
  format?: string;
  prefix?: string;
  suffix?: string;
} {
  const labels = typeof chart.labels === 'object' ? chart.labels : {};
  return { format: labels.format, prefix: labels.prefix, suffix: labels.suffix };
}

/** Reads label placement, defaulting to automatic. @throws Never. */
export function labelPlacementOf(chart: ChartSpec): 'adaptive' | 'inside' | 'outside' {
  const placement = typeof chart.labels === 'object' ? chart.labels.placement : undefined;
  return placement === 'inside' || placement === 'outside' ? placement : 'adaptive';
}
