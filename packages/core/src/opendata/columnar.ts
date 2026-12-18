/**
 * Turns a columnar OpenData query result into the rows a chart imports. Each value becomes a
 * typed cell for core's `tableFromCells`, so the result gets the importer's checks and limits.
 */

import type { Cell, ImportedData } from '../document';
import { ImportRefusedError } from '../errors';
import { tableFromCells } from '../import/table';

/** Names and optional type hints correspond positionally to the cells of each row. */
export interface ColumnarResult {
  columns: string[];
  types?: string[];
  rows: unknown[][];
}

/**
 * Type names whose values are calendar dates or instants, in any case: OpenData sends `date` and
 * `timestamp`, and DuckDB's own names (DATE, TIMESTAMP WITH TIME ZONE...) match too.
 */
const DATE_TYPE = /^(date|timestamp)/i;

/** A space between date and time, which DuckDB's own text form uses and `Date` may not parse. */
const SPACE_SEPARATOR = /^(\d{4}-\d{2}-\d{2}) /;

/** A time with no zone at the end of an ISO value, such as OpenData's `2024-01-05T10:30:00`. */
const ZONELESS_TIME = /T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

/**
 * Reads `result` through the cell importer: DATE and TIMESTAMP columns become dates, numbers,
 * booleans and strings keep their type, other values become JSON text and nulls empty cells.
 * @throws {ImportRefusedError} When the result has no rows, a date column holds a value that
 * isn't a date, or the importer refuses it (repeated headings, more than 20,000 rows, over 5 MB).
 * @throws {ProjectFormatError} When a row has more values than there are columns, or no row has
 * a value.
 */
export function importedFromResult(result: ColumnarResult): ImportedData {
  if (result.rows.length === 0) throw new ImportRefusedError('OpenData returned no rows.');
  const dateColumns = result.columns.map((_, index) => DATE_TYPE.test(result.types?.[index] ?? ''));
  // A short row is padded with empty cells; a long one keeps its extra values so the importer
  // refuses it as ragged instead of dropping them.
  const dataRows = result.rows.map((row, rowIndex) =>
    Array.from({ length: Math.max(result.columns.length, row.length) }, (_, index) =>
      dateColumns[index] ? dateCell(rowIndex + 1, index + 1, row[index]) : valueCell(row[index]),
    ),
  );
  return tableFromCells([result.columns, ...dataRows]);
}

/** A non-date value as a cell; anything that isn't text, a number or a boolean becomes JSON text. */
function valueCell(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return value;
  return JSON.stringify(value);
}

/**
 * A DATE or TIMESTAMP value as a `Date`, or null when it's empty.
 * @throws {ImportRefusedError} When the value doesn't read as a date.
 */
function dateCell(row: number, column: number, value: unknown): Cell {
  if (value === null || value === undefined) return null;
  const date = typeof value === 'string' ? new Date(utcText(value)) : new Date(Number.NaN);
  if (Number.isNaN(date.getTime()))
    throw new ImportRefusedError(
      `Row ${row}, column ${column} needs a date. Cast the value to DATE or TIMESTAMP in the query.`,
    );
  return date;
}

/**
 * `text` with a `T` between date and time and, when it names no zone, a `Z`. The importer treats
 * every date as UTC, and `Date` would otherwise read a zoneless time in the browser's zone.
 */
function utcText(text: string): string {
  const separated = text.replace(SPACE_SEPARATOR, '$1T');
  return ZONELESS_TIME.test(separated) ? `${separated}Z` : separated;
}
