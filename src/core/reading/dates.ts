/**
 * Reads dates as a column writes them, and writes them back the same way.
 * This version reads only ISO dates (`2020-03-04`, and timestamps with a zone),
 * the ones today's import accepts; years, months, quarters and day-first or
 * month-first days come with the full reader.
 */

import type { DatePattern } from './types';

/** ISO days, optionally with a time and a zone; the calendar day is checked separately. */
const ISO_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

function isCalendarDay(day: string): boolean {
  const midnight = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0, 10) === day;
}

function readIso(text: string): string | null {
  if (!ISO_PATTERN.test(text) || !Number.isFinite(Date.parse(text))) return null;
  if (!isCalendarDay(text.slice(0, 10))) return null;
  return text.length === 10 ? text : new Date(text).toISOString();
}

/**
 * Every date pattern that reads the most of `values`, with how many read; null when none read.
 * Two patterns mean the column fits both (day first listed first). `heading` decides whether
 * whole numbers may be years. Values are trimmed and non-empty.
 * @throws Never: a value that does not read is counted out, not refused.
 */
export function detectDatePatterns(
  values: readonly string[],
  _heading: string,
): { patterns: DatePattern[]; matched: number } | null {
  const matched = values.filter((value) => readIso(value) !== null).length;
  return matched ? { patterns: ['ISO'], matched } : null;
}

/**
 * The ISO text of the date `text` writes in `pattern`, at the pattern's precision (`2020`,
 * `2020-03`, `2020-03-04`, or a full timestamp), or null when it does not read.
 * @throws Never: text that does not read gives null.
 */
export function readDate(text: string, pattern: DatePattern): string | null {
  return pattern === 'ISO' ? readIso(text) : null;
}

/**
 * The text the grid shows and edits for the stored ISO date `iso` in `pattern`.
 * @throws Never.
 */
export function dateText(iso: string, _pattern: DatePattern): string {
  return iso;
}
