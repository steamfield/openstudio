/**
 * Reads dates as a column writes them, and writes them back the same way.
 * Every pattern in the fixed `DatePattern` list is a strict regular expression plus a
 * calendar check; nothing reads a locale or a time zone, so all dates are UTC calendar values.
 * Dates are stored as ISO text at the precision the pattern writes: `2020`, `2020-03`, `2020-03-04`,
 * or a full UTC timestamp for ISO values that carry a time.
 */

import type { DatePattern } from './types';

/** ISO days, optionally with a time and a zone; the calendar day is checked separately. */
const ISO_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

const MONTH_ABBREVIATIONS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];
const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/** Detection order: when patterns tie, the first listed wins unless they are the two day orders. */
const DETECTION_ORDER: readonly DatePattern[] = [
  'YYYY',
  'YYYY-MM',
  'MM/YYYY',
  'MMM YYYY',
  'MMMM YYYY',
  'YYYY Qq',
  'Qq YYYY',
  'YYYY-Qq',
  'ISO',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD.MM.YYYY',
  'D MMM YYYY',
  'MMM D, YYYY',
];

const DAY_ORDER_PAIR: [DatePattern, DatePattern] = ['DD/MM/YYYY', 'MM/DD/YYYY'];
const MIN_YEAR = 1000;
const MAX_YEAR = 2999;
const YEAR_HEADING_WORDS = new Set(['year', 'yr', 'fy', 'date', 'period', 'time']);

function pad(number: number, width: number): string {
  return String(number).padStart(width, '0');
}

function isCalendarDay(day: string): boolean {
  const midnight = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0, 10) === day;
}

/** The ISO day for year, month and day numbers, or null when the calendar has no such day. */
function isoDay(year: string, month: number, day: number): string | null {
  const text = `${year}-${pad(month, 2)}-${pad(day, 2)}`;
  return isCalendarDay(text) ? text : null;
}

function isoMonth(year: string, month: number): string | null {
  return month >= 1 && month <= 12 ? `${year}-${pad(month, 2)}` : null;
}

/** The 1-based month a name writes, or 0. `names` is the abbreviation or the full-name list. */
function monthNumber(name: string, names: readonly string[]): number {
  return names.indexOf(name.toLowerCase()) + 1;
}

function readIso(text: string): string | null {
  if (!ISO_PATTERN.test(text) || !Number.isFinite(Date.parse(text))) return null;
  if (!isCalendarDay(text.slice(0, 10))) return null;
  return text.length === 10 ? text : new Date(text).toISOString();
}

function readYear(text: string): string | null {
  if (!/^\d{4}$/.test(text)) return null;
  const year = Number(text);
  return year >= MIN_YEAR && year <= MAX_YEAR ? text : null;
}

/** Reads `text` against `expression`; `build` turns the captured groups into ISO text or null. */
function readMatch(
  text: string,
  expression: RegExp,
  build: (groups: string[]) => string | null,
): string | null {
  const match = expression.exec(text);
  return match ? build(match.slice(1)) : null;
}

const quarterStart = (year: string, quarter: string): string | null =>
  Number(quarter) >= 1 && Number(quarter) <= 4
    ? `${year}-${pad((Number(quarter) - 1) * 3 + 1, 2)}`
    : null;

const READERS: Record<DatePattern, (text: string) => string | null> = {
  YYYY: readYear,
  'YYYY-MM': (text) => readMatch(text, /^(\d{4})-(\d{2})$/, ([y, m]) => isoMonth(y, Number(m))),
  'MM/YYYY': (text) => readMatch(text, /^(\d{2})\/(\d{4})$/, ([m, y]) => isoMonth(y, Number(m))),
  'MMM YYYY': (text) =>
    readMatch(text, /^([A-Za-z]{3}) (\d{4})$/, ([name, y]) =>
      isoMonth(y, monthNumber(name, MONTH_ABBREVIATIONS)),
    ),
  'MMMM YYYY': (text) =>
    readMatch(text, /^([A-Za-z]{3,9}) (\d{4})$/, ([name, y]) =>
      isoMonth(y, monthNumber(name, MONTH_NAMES)),
    ),
  'YYYY Qq': (text) => readMatch(text, /^(\d{4}) Q(\d)$/, ([y, q]) => quarterStart(y, q)),
  'Qq YYYY': (text) => readMatch(text, /^Q(\d) (\d{4})$/, ([q, y]) => quarterStart(y, q)),
  'YYYY-Qq': (text) => readMatch(text, /^(\d{4})-Q(\d)$/, ([y, q]) => quarterStart(y, q)),
  ISO: readIso,
  'DD/MM/YYYY': (text) =>
    readMatch(text, /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, ([d, m, y]) =>
      isoDay(y, Number(m), Number(d)),
    ),
  'MM/DD/YYYY': (text) =>
    readMatch(text, /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, ([m, d, y]) =>
      isoDay(y, Number(m), Number(d)),
    ),
  'DD.MM.YYYY': (text) =>
    readMatch(text, /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, ([d, m, y]) =>
      isoDay(y, Number(m), Number(d)),
    ),
  'D MMM YYYY': (text) =>
    readMatch(text, /^([1-9]\d?) ([A-Za-z]{3,9}) (\d{4})$/, ([d, name, y]) =>
      isoDay(y, dayPatternMonth(name), Number(d)),
    ),
  'MMM D, YYYY': (text) =>
    readMatch(text, /^([A-Za-z]{3,9}) ([1-9]\d?), (\d{4})$/, ([name, d, y]) =>
      isoDay(y, dayPatternMonth(name), Number(d)),
    ),
};

/** Day patterns take abbreviations and full names alike. */
function dayPatternMonth(name: string): number {
  return monthNumber(name, MONTH_ABBREVIATIONS) || monthNumber(name, MONTH_NAMES);
}

/** Whether a word in the heading identifies a column of calendar years. */
export function isYearHeading(heading: string): boolean {
  const words = heading.toLowerCase().match(/\p{L}+/gu) ?? [];
  return words.some((word) => YEAR_HEADING_WORDS.has(word));
}

function candidatePatterns(heading: string): DatePattern[] {
  const yearLike = isYearHeading(heading);
  return DETECTION_ORDER.filter((pattern) => pattern !== 'YYYY' || yearLike);
}

/**
 * Every date pattern that reads the most of `values`, with how many read; null when none read.
 * Only the two day orders can come back together (day first listed first), since only they
 * write the same text differently. `heading` decides whether whole numbers may be years.
 * Values are trimmed and non-empty.
 * @throws Never: a value that does not read is counted out, not refused.
 */
export function detectDatePatterns(
  values: readonly string[],
  heading: string,
): { patterns: DatePattern[]; matched: number } | null {
  const counts = candidatePatterns(heading).map((pattern) => ({
    pattern,
    matched: values.filter((value) => READERS[pattern](value) !== null).length,
  }));
  const best = Math.max(0, ...counts.map((count) => count.matched));
  if (best === 0) return null;
  const leaders = counts.filter((count) => count.matched === best).map((count) => count.pattern);
  const bothDayOrders = DAY_ORDER_PAIR.every((pattern) => leaders.includes(pattern));
  return { patterns: bothDayOrders ? [...DAY_ORDER_PAIR] : [leaders[0]], matched: best };
}

/**
 * The ISO text of the date `text` writes in `pattern`, at the pattern's precision (`2020`,
 * `2020-03`, `2020-03-04`, or a full timestamp), or null when it does not read.
 * @throws Never: text that does not read gives null.
 */
export function readDate(text: string, pattern: DatePattern): string | null {
  return READERS[pattern](text);
}

function capitalized(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const monthAbbreviation = (month: number): string => capitalized(MONTH_ABBREVIATIONS[month - 1]);
const monthFullName = (month: number): string => capitalized(MONTH_NAMES[month - 1]);

/**
 * The text the grid shows and edits for the stored ISO date `iso` in `pattern`.
 * Stored values come from `readDate`, so they are well formed.
 * @throws Never.
 */
export function dateText(iso: string, pattern: DatePattern): string {
  const year = iso.slice(0, 4);
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const quarter = Math.floor((month - 1) / 3) + 1;
  switch (pattern) {
    case 'YYYY':
      return year;
    case 'YYYY-MM':
      return iso.slice(0, 7);
    case 'MM/YYYY':
      return `${pad(month, 2)}/${year}`;
    case 'MMM YYYY':
      return `${monthAbbreviation(month)} ${year}`;
    case 'MMMM YYYY':
      return `${monthFullName(month)} ${year}`;
    case 'YYYY Qq':
      return `${year} Q${quarter}`;
    case 'Qq YYYY':
      return `Q${quarter} ${year}`;
    case 'YYYY-Qq':
      return `${year}-Q${quarter}`;
    case 'ISO':
      return iso;
    case 'DD/MM/YYYY':
      return `${pad(day, 2)}/${pad(month, 2)}/${year}`;
    case 'MM/DD/YYYY':
      return `${pad(month, 2)}/${pad(day, 2)}/${year}`;
    case 'DD.MM.YYYY':
      return `${pad(day, 2)}.${pad(month, 2)}.${year}`;
    case 'D MMM YYYY':
      return `${day} ${monthAbbreviation(month)} ${year}`;
    case 'MMM D, YYYY':
      return `${monthAbbreviation(month)} ${day}, ${year}`;
  }
}
