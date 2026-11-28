import type { ReaderObservation, ReaderSelection } from '@opendata-ai/openchart-core';
import type { ObservationComparison } from '@opendata-ai/openchart-engine';
import type { SupportedSpec } from '../../Preview';

/**
 * Lane g. What the observation details show, worked out from the reader's
 * selection. Pure: ports the logic of ReaderPanel.tsx:14-28 and :50-80.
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

/**
 * The observations to show: every pinned one when anything is pinned, else the
 * previewed one, else none.
 */
export function observationsOf(selection: ReaderSelection): ReaderObservation[] {
  void selection;
  throw new Error('not implemented');
}

/**
 * The rows of one observation's `dl`, in the datum's key order, without identity
 * fields. An aggregate starts with "Observation" / "Aggregated group", and a
 * filtered one with "Status" / "Filtered out".
 */
export function datumRows(item: ReaderObservation, spec: SupportedSpec): DatumRow[] {
  void item;
  void spec;
  throw new Error('not implemented');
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
  void observations;
  void spec;
  throw new Error('not implemented');
}
