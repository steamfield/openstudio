/**
 * Turns a columnar OpenData query result into the rows a chart imports. Each value becomes a
 * typed cell for core's `tableFromCells`, so the result gets the importer's checks and limits.
 */

import type { Cell, ImportedData } from '@openstudio/core/document';
import { ImportRefusedError } from '@openstudio/core/errors';
import { tableFromCells } from '@openstudio/core/import/table';
import type { QueryResult } from './client';

/** DuckDB type names whose values are calendar dates or instants (DATE, TIMESTAMP, TIMESTAMPTZ...). */
const DATE_TYPE = /^(DATE|TIMESTAMP)/i;

/** DuckDB writes timestamps as `2024-01-05 10:30:00`; the space is not ISO, the `T` is. */
const TIMESTAMP_SEPARATOR = /^(\d{4}-\d{2}-\d{2}) /;

/**
 * Reads `result` through the cell importer: DATE and TIMESTAMP columns become dates, numbers,
 * booleans and strings keep their type, other values become JSON text and nulls empty cells.
 * @throws {ImportRefusedError} When the result has no rows, a date column holds a value that
 * isn't a date, or the importer refuses it (repeated headings, more than 20,000 rows, over 5 MB).
 * @throws {ProjectFormatError} When a row has more values than there are columns, or no row has
 * a value.
 */
export function importedFromResult(result: QueryResult): ImportedData {
  if (result.rows.length === 0) throw new ImportRefusedError('OpenData returned no rows.');
  const dateColumns = result.columns.map((_, index) => DATE_TYPE.test(result.types[index] ?? ''));
  // A short row is padded with empty cells; a long one keeps its extra values so the importer
  // refuses it as ragged instead of dropping them.
  const dataRows = result.rows.map((row) =>
    Array.from({ length: Math.max(result.columns.length, row.length) }, (_, index) =>
      dateColumns[index]
        ? dateCell(result.columns[index] ?? '', row[index])
        : valueCell(row[index]),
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
function dateCell(column: string, value: unknown): Cell {
  if (value === null || value === undefined) return null;
  const date =
    typeof value === 'string'
      ? new Date(value.replace(TIMESTAMP_SEPARATOR, '$1T'))
      : new Date(Number.NaN);
  if (Number.isNaN(date.getTime()))
    throw new ImportRefusedError(
      `Column “${column}” is a date column, but OpenData sent “${String(value).slice(0, 40)}”.`,
    );
  return date;
}
