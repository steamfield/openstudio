/** Calculates change and ranking between two values of one measure, for one row per label. */
import type { StudioProject } from '../project';

/** The fields and period to compare. Wide data has a column per period, long data a time column. */
export type CompareInput = {
  label: string;
  measure: 'absolute' | 'percent';
  ranking: 'largestGain' | 'largestDecline' | 'all';
} & (
  | { shape: 'wide'; start: string; end: string }
  | { shape: 'long'; time: string; value: string; start: string; end: string }
);

/** One label's values at full precision, or why its change is undefined. */
export interface ComparedRow {
  label: string;
  start: number | null;
  end: number | null;
  change: number | null;
  undefinedReason?: string;
}

/** The calculated answer. The table and the conclusion come from the same rows. */
export interface Comparison {
  input: CompareInput;
  rows: ComparedRow[];
  /** Every label tied for the lead, in label order. */
  leaders: string[];
  conclusion: string;
}

/** A comparison, or why these fields can't be compared. */
export type CompareOutcome = { ok: true; comparison: Comparison } | { ok: false; message: string };

/** Compares the prepared rows without combining duplicates or reading `withheld` columns. */
export function compareValues(
  _project: StudioProject,
  _input: CompareInput,
  _options: { withheld?: readonly string[] } = {},
): CompareOutcome {
  return { ok: false, message: 'Comparisons are not available.' };
}
