import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import type { SelectOption } from '../../../ui';

/**
 * Lane c. The getters and setters behind chart Refine, one pair per Select, and
 * the encoding guard. Pure: ports the value logic of ChartControls.tsx:156-474.
 * Option lists are declared with their final types; lane c fills them with the
 * labels in each JSDoc, which keep the prototype's wording.
 */

/** "Endpoint labels": automatic, shown, or hidden. */
export type EndpointLabelsChoice = 'auto' | 'on' | 'off';
/** "Data labels": automatic, hidden, every value, or the endpoints. */
export type DataLabelsChoice = 'auto' | 'none' | 'all' | 'endpoints';
/** "Zero baseline": automatic, include zero (`true`), or fit the observations (`false`). */
export type ZeroBaselineChoice = 'auto' | 'true' | 'false';
/** A category order; `custom` is an authored order array, shown but not choosable. */
export type CategoryOrderChoice = 'source' | 'ascending' | 'descending' | 'custom';
/** "Area comparison": stacked totals, share of total, or overlapping series. */
export type AreaComparisonChoice = 'zero' | 'normalize' | 'overlap';

/** Automatic, Shown, "Hidden · use legend". */
export const ENDPOINT_LABEL_OPTIONS: readonly SelectOption<EndpointLabelsChoice>[] = [];
/** Automatic, Hidden, "All values", Endpoints. */
export const DATA_LABEL_OPTIONS: readonly SelectOption<DataLabelsChoice>[] = [];
/** "Automatic for this chart", "Include zero", "Fit the observations". */
export const ZERO_BASELINE_OPTIONS: readonly SelectOption<ZeroBaselineChoice>[] = [];
/** "Source order", Ascending, Descending; then "Authored custom order (retained)", disabled. */
export const CATEGORY_ORDER_OPTIONS: readonly SelectOption<CategoryOrderChoice>[] = [];
/** "Stacked totals", "Share of total", "Overlapping series". */
export const AREA_COMPARISON_OPTIONS: readonly SelectOption<AreaComparisonChoice>[] = [];

/**
 * `chart` with `encoding`, after the observation check: when the field roles or
 * types change, `assertCompositionObservations` must accept the new encoding.
 * @throws The check's message, such as "...Use Data to filter or summarize...".
 */
export function checkedEncoding(chart: ChartSpec, encoding: Encoding): ChartSpec {
  void chart;
  void encoding;
  throw new Error('not implemented');
}

/** The "Endpoint labels" choice: `false` or `{show:false}` is off, `true` or `{show:true}` on. */
export function endpointLabelsValue(chart: ChartSpec): EndpointLabelsChoice {
  void chart;
  throw new Error('not implemented');
}

/**
 * `chart` with endpoint labels set to `choice`, keeping an object's other
 * fields: off on `{format}` gives `{format, show:false}`; auto drops `show`.
 */
export function withEndpointLabels(chart: ChartSpec, choice: EndpointLabelsChoice): ChartSpec {
  void chart;
  void choice;
  throw new Error('not implemented');
}

/** The "Data labels" choice: `false` is none, an object's `density`, else auto. */
export function dataLabelsValue(chart: ChartSpec): DataLabelsChoice {
  void chart;
  throw new Error('not implemented');
}

/** `chart` with data labels set to `choice`: none is `false`; others keep the label object's fields. */
export function withDataLabels(chart: ChartSpec, choice: DataLabelsChoice): ChartSpec {
  void chart;
  void choice;
  throw new Error('not implemented');
}

/** The "Zero baseline" choice for a quantitative channel. */
export function zeroBaselineValue(channel: EncodingChannel): ZeroBaselineChoice {
  void channel;
  throw new Error('not implemented');
}

/** `channel` with `scale.zero` set: auto leaves it undefined. */
export function withZeroBaseline(
  channel: EncodingChannel,
  choice: ZeroBaselineChoice,
): EncodingChannel {
  void channel;
  void choice;
  throw new Error('not implemented');
}

/** The category order of a nominal or ordinal channel; an order array reads `custom`. */
export function categoryOrderValue(channel: EncodingChannel): CategoryOrderChoice {
  void channel;
  throw new Error('not implemented');
}

/** `channel` sorted by `choice`; source order writes `sort: null`. */
export function withCategoryOrder(
  channel: EncodingChannel,
  choice: Exclude<CategoryOrderChoice, 'custom'>,
): EncodingChannel {
  void channel;
  void choice;
  throw new Error('not implemented');
}

/** The "Area comparison" choice: y's `stack` null or false is overlap, 'normalize' is share. */
export function areaComparisonValue(chart: ChartSpec): AreaComparisonChoice {
  void chart;
  throw new Error('not implemented');
}

/** The chart's encoding with y's `stack` set by `choice`: overlap writes `stack: null`. */
export function withAreaComparison(chart: ChartSpec, choice: AreaComparisonChoice): Encoding {
  void chart;
  void choice;
  throw new Error('not implemented');
}

/**
 * The mark section's title: Bars, Lines, Areas, Points, Lollipops, Intervals,
 * Histogram or Slices for bar, line, area, point, lollipop, range, histogram and
 * arc (a mark may be a string or `{ type }`); "Marks" for anything else.
 */
export function markSectionTitle(chart: ChartSpec): string {
  void chart;
  throw new Error('not implemented');
}
