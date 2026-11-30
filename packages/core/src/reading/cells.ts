/**
 * One cell value in its column's format, both ways: text to a stored value, and a stored
 * value back to the text the grid shows, edits and copies.
 */

import { CellReadError } from '../errors';
import { dateText, readDate } from './dates';
import { numberText, PLAIN_NUMBER, readNumber } from './numbers';
import type { ColumnFormat, NumberFormat } from './types';

/** Values that mean "no value" in number and date columns, so they count as empty. */
const PLACEHOLDERS: ReadonlySet<string> = new Set(['-', '–', '—', 'n/a', 'N/A', 'NA', '..', '…']);

/** The value whose written form shows a number format in the refusal sentence. */
const SAMPLE_NUMBER = 1234.5;

/**
 * The format a column of `type` is read with: its `stored` format, else today's strict one
 * (plain numbers, ISO dates, text).
 * @throws Never.
 */
export function columnFormat(type: ColumnFormat['type'], stored?: ColumnFormat): ColumnFormat {
  if (stored) return stored;
  if (type === 'number') return { type: 'number', number: PLAIN_NUMBER };
  if (type === 'date') return { type: 'date', date: 'ISO' };
  return { type: 'text' };
}

/**
 * Whether trimmed `text` is empty for reading: blank, or one of the placeholders such as `n/a`.
 * @throws Never.
 */
export function isEmptyValue(text: string): boolean {
  return text === '' || PLACEHOLDERS.has(text);
}

/**
 * The value `text` reads as in `format`: null for an empty or placeholder value, undefined when
 * the text does not read. A text format reads every value, and only the empty string is null.
 * @throws Never: text that does not read gives undefined.
 */
export function readValue(text: string, format: ColumnFormat): number | string | null | undefined {
  if (format.type === 'text') return text === '' ? null : text;
  const trimmed = text.trim();
  if (isEmptyValue(trimmed)) return null;
  const value =
    format.type === 'number' ? readNumber(trimmed, format.number) : readDate(trimmed, format.date);
  return value ?? undefined;
}

/**
 * The value to store for `text` typed or pasted into `column`: a number, ISO date text, the
 * text itself, or null for empty text and, in number and date columns, placeholders. No
 * `format` means a text column. A number or date column with no stored format is read with
 * today's strict format (plain numbers, ISO dates), which the caller passes in.
 * @throws {CellReadError} When the text does not read in the format, with the sentence
 * "“8.1*” is not a number in Rate (1,234.5). Correct the value or read Rate as text."
 * The parenthesis is left out for today's strict formats:
 * "“8.1*” is not a number in Rate. Correct the value or read Rate as text."
 */
export function readCell(
  text: string,
  format: ColumnFormat | undefined,
  column: string,
): number | string | null {
  if (!format || format.type === 'text') return readValue(text, { type: 'text' }) ?? null;
  const value = readValue(text, format);
  if (value === undefined) throw new CellReadError(unreadSentence(text, format, column));
  return value;
}

/**
 * The text a stored value is written as in its column's format: what the grid shows and
 * edits, and what copying the cell gives. Null and undefined give empty text.
 * @throws Never.
 */
export function cellText(value: unknown, format: ColumnFormat | undefined): string {
  if (value == null) return '';
  if (format?.type === 'number' && typeof value === 'number')
    return numberText(value, format.number);
  if (format?.type === 'date' && typeof value === 'string') return dateText(value, format.date);
  return String(value);
}

/** The refusal for `text` that does not read in the number or date `format` of `column`. */
function unreadSentence(
  text: string,
  format: Exclude<ColumnFormat, { type: 'text' }>,
  column: string,
): string {
  const example = formatExample(format);
  const where = example ? `${column} (${example})` : column;
  return `“${text}” is not a ${format.type} in ${where}. Correct the value or read ${column} as text.`;
}

/** How the format writes values, such as "1,234.5" or "DD/MM/YYYY"; null for today's strict formats. */
function formatExample(format: Exclude<ColumnFormat, { type: 'text' }>): string | null {
  if (format.type === 'date') return format.date === 'ISO' ? null : format.date;
  return isPlainNumber(format.number) ? null : numberText(SAMPLE_NUMBER, format.number);
}

function isPlainNumber(format: NumberFormat): boolean {
  const keys = Object.keys(PLAIN_NUMBER) as (keyof NumberFormat)[];
  return keys.every((key) => format[key] === PLAIN_NUMBER[key]);
}
