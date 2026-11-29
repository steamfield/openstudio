/**
 * Reads one column of imported text and says which format it reads under. Dates are tried
 * before numbers, so `2020` under "Year" is a date; a column reads as a number or a date only
 * when every non-empty value reads, and otherwise stays text with a near miss when at least
 * half its values read under one format.
 */

import { detectDatePatterns, readDate } from './dates';
import { detectNumberFormat, readNumber } from './numbers';
import type { ColumnFormat, ColumnReading } from './types';

/** Values that mean "no value" in number and date columns, so they count as empty. */
const PLACEHOLDERS: ReadonlySet<string> = new Set(['-', '–', '—', 'n/a', 'N/A', 'NA', '..', '…']);
/** How many unread rows a reading lists. */
const MAX_UNREAD_ROWS = 20;
const TEXT_FORMAT: ColumnFormat = { type: 'text' };

/** A format a column might read under, with how many of its values read. */
interface Candidate {
  format: ColumnFormat;
  matched: number;
}

/**
 * Whether trimmed `text` is empty for reading: blank, or one of the placeholders such as `n/a`.
 * @throws Never.
 */
export function isEmptyValue(text: string): boolean {
  return text === '' || PLACEHOLDERS.has(text);
}

/**
 * Whether trimmed, non-empty `text` reads under the number or date `format`. Text formats read
 * everything.
 * @throws Never.
 */
export function readsUnder(text: string, format: ColumnFormat): boolean {
  if (format.type === 'number') return readNumber(text, format.number) !== null;
  if (format.type === 'date') return readDate(text, format.date) !== null;
  return true;
}

/**
 * How the column `heading` reads: dates first, then numbers, else text. Placeholders such as
 * `n/a` and `-` count as empty. A text column names the rows that did not read and, when at
 * least half its values read under one format, that near miss; a column that fits two date
 * readings stays text and lists both in `ambiguous`.
 * @throws Never: a value that does not read is reported in the reading, not refused.
 */
export function readColumn(heading: string, values: readonly string[]): ColumnReading {
  const trimmed = values.map((value) => value.trim());
  const present = trimmed.filter((value) => !isEmptyValue(value));
  const total = present.length;
  const textReading: ColumnReading = { format: TEXT_FORMAT, matched: total, total, unread: [] };
  if (!total) return textReading;

  const dates = detectDatePatterns(present, heading);
  if (dates && dates.matched === total) {
    const [first, second] = dates.patterns;
    if (second) return { ...textReading, ambiguous: [first, second] };
    return { format: { type: 'date', date: first }, matched: total, total, unread: [] };
  }
  const numbers = detectNumberFormat(present);
  if (numbers && numbers.matched === total) {
    return {
      format: { type: 'number', number: numbers.format },
      matched: total,
      total,
      unread: [],
    };
  }

  const best = bestCandidate([
    dates && { format: { type: 'date', date: dates.patterns[0] }, matched: dates.matched },
    numbers && { format: { type: 'number', number: numbers.format }, matched: numbers.matched },
  ]);
  if (!best || best.matched * 2 < total) return textReading;
  return { ...textReading, unread: unreadRows(trimmed, best.format), nearMiss: best };
}

/** The candidate with the most matches; the earlier one wins a tie, so dates beat numbers. */
function bestCandidate(candidates: readonly (Candidate | null)[]): Candidate | null {
  let best: Candidate | null = null;
  for (const candidate of candidates) {
    if (candidate && (!best || candidate.matched > best.matched)) best = candidate;
  }
  return best;
}

/** The first rows whose non-empty value does not read under `format`, in row order. */
function unreadRows(trimmed: readonly string[], format: ColumnFormat): number[] {
  const rows: number[] = [];
  for (const [row, value] of trimmed.entries()) {
    if (rows.length === MAX_UNREAD_ROWS) break;
    if (!isEmptyValue(value) && !readsUnder(value, format)) rows.push(row);
  }
  return rows;
}
