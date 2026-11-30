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

/** The "Endpoint labels" choice: `false` or `{show:false}` is off, `true` or `{show:true}` on. @throws Error Until implemented. */
export function endpointLabelsValue(_chart: ChartSpec): EndpointLabelsChoice {
  throw new Error('not implemented');
}

/** The "Data labels" choice: `false` is none, an object's `density`, else auto. @throws Error Until implemented. */
export function dataLabelsValue(_chart: ChartSpec): DataLabelsChoice {
  throw new Error('not implemented');
}

/** The "Zero baseline" choice for a quantitative channel. @throws Error Until implemented. */
export function zeroBaselineValue(_channel: EncodingChannel): ZeroBaselineChoice {
  throw new Error('not implemented');
}

/** The category order of a nominal or ordinal channel; an order array reads `custom`. @throws Error Until implemented. */
export function categoryOrderValue(_channel: EncodingChannel): CategoryOrderChoice {
  throw new Error('not implemented');
}

/** The "Area comparison" choice: y's `stack` null or false is overlap, 'normalize' is share. @throws Error Until implemented. */
export function areaComparisonValue(_chart: ChartSpec): AreaComparisonChoice {
  throw new Error('not implemented');
}

/** Reads an axis title. @throws Error Until implemented. */
export function axisTitleOf(_channel: EncodingChannel): string {
  throw new Error('not implemented');
}
/** Reads axis visibility. @throws Error Until implemented. */
export function axisShownOf(_channel: EncodingChannel): boolean {
  throw new Error('not implemented');
}
