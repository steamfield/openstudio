/** One cell value in its column's format, both ways: text to a stored value, and back. */

import type { ColumnFormat } from './types';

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
  _text: string,
  _format: ColumnFormat | undefined,
  _column: string,
): number | string | null {
  throw new Error('not implemented: readCell');
}

/**
 * The text a stored value is written as in its column's format: what the grid shows and
 * edits, and what copying the cell gives. Null and undefined give empty text.
 * @throws Never.
 */
export function cellText(_value: unknown, _format: ColumnFormat | undefined): string {
  throw new Error('not implemented: cellText');
}
