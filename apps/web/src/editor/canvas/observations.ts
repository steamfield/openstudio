import type { ChartSpec, ReaderObservation, ReaderSelection } from '@opendata-ai/openchart-core';
import { compareObservations, type ObservationComparison } from '@opendata-ai/openchart-engine';
import { chartOf } from '@openstudio/core/spec-kind';
import type { SupportedSpec } from './Preview';

/**
 * What the observation details show, worked out from the reader's
 * selection. Pure.
 */

/** One `dt`/`dd` pair of an observation. */
export interface DatumRow {
  /** The field's label (its metadata `label`, else its name), then " (unit)" when it has one. */
  term: string;
  /**
   * The value as text: "Missing" for null or undefined, an array joined with ", ",
   * and "was A, now B" when the observation's previous value differs.
   */
  detail: string;
}

const MISSING = 'Missing';

/** A datum value as the details print it. */
function valueText(value: unknown): string {
  if (value == null) return MISSING;
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

/** The field's label and unit, as its `dt` reads. */
function termOf(key: string, spec: SupportedSpec): string {
  const metadata = spec.fields?.[key];
  const label = metadata?.label ?? key;
  return metadata?.unit ? `${label} (${metadata.unit})` : label;
}

/** The value now, or "was A, now B" when the observation's previous datum held something else. */
function detailOf(key: string, item: ReaderObservation): string {
  const now = valueText(item.datum[key]);
  if (!item.previous) return now;
  const was = valueText(item.previous[key]);
  return was === now ? now : `was ${was}, now ${now}`;
}

/**
 * The observations to show: every pinned one when anything is pinned, else the
 * previewed one, else none.
 */
export function observationsOf(selection: ReaderSelection): ReaderObservation[] {
  if (selection.pinned.length > 0) return selection.pinned;
  return selection.preview ? [selection.preview] : [];
}

/**
 * The rows of one observation's `dl`, in the datum's key order, without identity
 * fields. An aggregate starts with "Observation" / "Aggregated group", and a
 * filtered one with "Status" / "Filtered out".
 */
export function datumRows(item: ReaderObservation, spec: SupportedSpec): DatumRow[] {
  const status: DatumRow[] = [];
  if (item.kind === 'aggregate') status.push({ term: 'Observation', detail: 'Aggregated group' });
  if (item.state === 'filtered') status.push({ term: 'Status', detail: 'Filtered out' });
  const values = Object.keys(item.datum)
    .filter((key) => spec.fields?.[key]?.role !== 'identity')
    .map((key) => ({ term: termOf(key, spec), detail: detailOf(key, item) }));
  return [...status, ...values];
}

/** The chart's measure: y when it is quantitative, else x. */
function measureField(chart: ChartSpec): string | undefined {
  const { x, y } = chart.encoding;
  return y?.type === 'quantitative' ? y.field : x?.field;
}

/**
 * The change between the first two observations on the chart's measure (y when
 * quantitative, else x), or null when the spec is not a chart, the measure has
 * no field metadata, or either value is not a number.
 */
export function comparisonOf(
  observations: readonly ReaderObservation[],
  spec: SupportedSpec,
): ObservationComparison | null {
  const chart = chartOf(spec);
  if (!chart) return null;
  const field = measureField(chart);
  const metadata = field ? chart.fields?.[field] : undefined;
  if (!field || !metadata) return null;
  const before = observations[0]?.datum[field];
  const after = observations[1]?.datum[field];
  if (typeof before !== 'number' || typeof after !== 'number') return null;
  return compareObservations(before, after, metadata, metadata);
}
