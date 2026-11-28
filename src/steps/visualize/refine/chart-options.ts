import type { ChartSpec, Encoding, EncodingChannel, LabelSpec } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, encodingRows } from '../../../composition';
import type { SelectOption } from '../../../ui';

/**
 * The getters and setters behind chart Refine, one pair per Select, and the
 * encoding guard. Pure: the value logic of the prototype's chart controls, with
 * their wording.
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

const ROLE_KEYS = ['x', 'y', 'color', 'facet', 'row', 'column'] as const;

function markName(chart: ChartSpec): string {
  return typeof chart.mark === 'string' ? chart.mark : chart.mark.type;
}

/** Each role's field and type, so a change of either shows up in a comparison. */
function roles(encoding: Encoding): unknown[] {
  return ROLE_KEYS.map((key) => {
    const channel = encoding[key];
    return channel && typeof channel === 'object' && 'field' in channel
      ? [channel.field, 'type' in channel ? channel.type : undefined]
      : null;
  });
}

/**
 * `chart` with `encoding`, after the observation check: when the field roles or
 * types change, `assertCompositionObservations` must accept the new encoding.
 * @throws The check's message, such as "...Use Data to filter or summarize...".
 */
export function checkedEncoding(chart: ChartSpec, encoding: Encoding): ChartSpec {
  if (JSON.stringify(roles(encoding)) !== JSON.stringify(roles(chart.encoding)))
    assertCompositionObservations(markName(chart), encoding, encodingRows(chart));
  return { ...chart, encoding } as ChartSpec;
}

function labelObject(labels: unknown): Record<string, unknown> | undefined {
  return typeof labels === 'object' && labels !== null ? { ...labels } : undefined;
}

/** The "Endpoint labels" choice: `false` or `{show:false}` is off, `true` or `{show:true}` on. */
export function endpointLabelsValue(chart: ChartSpec): EndpointLabelsChoice {
  const labels = chart.endpointLabels;
  if (labels === false || (typeof labels === 'object' && labels.show === false)) return 'off';
  if (labels === true || (typeof labels === 'object' && labels.show === true)) return 'on';
  return 'auto';
}

/**
 * `chart` with endpoint labels set to `choice`, keeping an object's other
 * fields: off on `{format}` gives `{format, show:false}`; auto drops `show`.
 */
export function withEndpointLabels(chart: ChartSpec, choice: EndpointLabelsChoice): ChartSpec {
  const existing = labelObject(chart.endpointLabels);
  if (choice === 'off')
    return {
      ...chart,
      endpointLabels: existing ? { ...existing, show: false } : false,
    } as ChartSpec;
  if (choice === 'on')
    return { ...chart, endpointLabels: existing ? { ...existing, show: true } : true } as ChartSpec;
  if (existing) delete existing.show;
  const kept = existing && Object.keys(existing).length > 0 ? existing : undefined;
  return { ...chart, endpointLabels: kept } as ChartSpec;
}

/** The "Data labels" choice: `false` is none, an object's `density`, else auto. */
export function dataLabelsValue(chart: ChartSpec): DataLabelsChoice {
  if (chart.labels === false) return 'none';
  if (typeof chart.labels === 'object') return (chart.labels.density ?? 'auto') as DataLabelsChoice;
  return 'auto';
}

/** `chart` with data labels set to `choice`: none is `false`; others keep the label object's fields. */
export function withDataLabels(chart: ChartSpec, choice: DataLabelsChoice): ChartSpec {
  if (choice === 'none') return { ...chart, labels: false };
  const density = choice as 'auto' | 'all' | 'endpoints';
  return { ...chart, labels: { ...labelObject(chart.labels), density } as LabelSpec };
}

/** The "Zero baseline" choice for a quantitative channel. */
export function zeroBaselineValue(channel: EncodingChannel): ZeroBaselineChoice {
  const zero = channel.scale?.zero;
  return zero === undefined ? 'auto' : (String(zero) as ZeroBaselineChoice);
}

/** `channel` with `scale.zero` set: auto leaves it undefined. */
export function withZeroBaseline(
  channel: EncodingChannel,
  choice: ZeroBaselineChoice,
): EncodingChannel {
  return {
    ...channel,
    scale: { ...channel.scale, zero: choice === 'auto' ? undefined : choice === 'true' },
  };
}

/** The category order of a nominal or ordinal channel; an order array reads `custom`. */
export function categoryOrderValue(channel: EncodingChannel): CategoryOrderChoice {
  if (typeof channel.sort === 'string') return channel.sort as CategoryOrderChoice;
  return channel.sort ? 'custom' : 'source';
}

/** `channel` sorted by `choice`; source order writes `sort: null`. */
export function withCategoryOrder(
  channel: EncodingChannel,
  choice: Exclude<CategoryOrderChoice, 'custom'>,
): EncodingChannel {
  return { ...channel, sort: choice === 'source' ? null : choice };
}

/** The "Area comparison" choice: y's `stack` null or false is overlap, 'normalize' is share. */
export function areaComparisonValue(chart: ChartSpec): AreaComparisonChoice {
  const stack = chart.encoding.y?.stack;
  if (stack === null || stack === false) return 'overlap';
  return stack === 'normalize' ? 'normalize' : 'zero';
}

/** The chart's encoding with y's `stack` set by `choice`: overlap writes `stack: null`. */
export function withAreaComparison(chart: ChartSpec, choice: AreaComparisonChoice): Encoding {
  const { y } = chart.encoding;
  if (!y) return chart.encoding;
  return { ...chart.encoding, y: { ...y, stack: choice === 'overlap' ? null : choice } };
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
  return MARK_TITLES[markName(chart)] ?? 'Marks';
}
