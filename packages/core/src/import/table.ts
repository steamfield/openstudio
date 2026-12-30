/**
 * A grid of imported cells to typed rows, with how each column was read. Checks run in a fixed
 * order: headings, reserved names, empty data, the row limit, ragged rows, the repeated-headings
 * size, and the size of the result.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import type { ColumnMeta } from '../project-format/types';
import { columnFormat, readValue } from '../reading/cells';
import { readColumn } from '../reading/detect';
import type { ColumnFormat } from '../reading/types';
import { checkNames, HeadingError, headerBelowTitle } from './headings';
import { checkImportSize, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from './limits';
import type { Cell, FieldType, ImportedData } from './types';

/** Headings that would reach an object's prototype if used as row keys. */
export const RESERVED_HEADINGS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);
/** How many times the size limit the rows may grow to once every row repeats every heading. */
const EXPANSION_ALLOWANCE = 5;
/** The field an import keeps each row's identity under when no heading takes the name. */
export const IDENTITY_KEY = '_rowId';

/** One data row and its row number in the table, counting the header as row 1. */
interface NumberedRow {
  cells: readonly Cell[];
  number: number;
}

/** How one column was read: its field type, its format, and the value stored for each row. */
interface TableColumn {
  type: FieldType;
  format: ColumnFormat;
  values: (number | string | null)[];
}

/**
 * Turns `cells` (the header row, then data rows) into imported rows. Text cells are read by
 * `readColumn`; typed Excel cells (numbers, dates) keep their type, booleans read as `TRUE` or
 * `FALSE`. Every column gets `columns[name] = { format, importedAs }`, and every row an identity
 * from `id` under `_rowId` (or more underscores when a heading takes that name).
 * @throws {ImportRefusedError} When headings are empty, repeated or reserved
 * ("Rename the reserved column heading before
 * importing."), or the data is over a limit ("Studio accepts up to 20,000 rows.", "Choose a
 * document smaller than 5 MB.").
 * @throws {ProjectFormatError} When there is no data row ("Add at least one data row below the
 * headings.") or a row is ragged ("Row 7 has 4 values and the header has 3 columns.").
 */
export function tableFromCells(
  cells: readonly (readonly Cell[])[],
  id: () => string = () => crypto.randomUUID(),
): ImportedData {
  const headings = checkedHeadings(cells);
  const data = checkedDataRows(cells, headings.length);
  checkRepeatedHeadings(headings, data);
  const columns = headings.map((heading, index) =>
    readTableColumn(
      heading,
      data.map((row) => row.cells[index]),
    ),
  );
  const key = identityKey(headings);
  const rows: DataRow[] = data.map((_, row) =>
    Object.fromEntries([
      [key, id()],
      ...headings.map((heading, index) => [heading, columns[index].values[row]]),
    ]),
  );
  checkImportSize(JSON.stringify(rows));
  return {
    key,
    rows,
    fields: Object.fromEntries(headings.map((heading, index) => [heading, columns[index].type])),
    columns: Object.fromEntries(
      headings.map((heading, index): [string, ColumnMeta] => [
        heading,
        { format: columns[index].format, importedAs: heading },
      ]),
    ),
  };
}

/**
 * The trimmed headings of `header`.
 * @throws {ImportRefusedError} When a heading is empty, repeated or reserved.
 */
function checkedHeadings(cells: readonly (readonly Cell[])[]): string[] {
  const header = cells[0] ?? [];
  const headings = header.map((cell) => String(cell ?? '').trim());
  if (!headings.length) throw new ImportRefusedError('Add column headings in row 1.');
  if (headings.some((heading) => RESERVED_HEADINGS.has(heading)))
    throw new ImportRefusedError('Rename the reserved column heading before importing.');
  if (headings.some((heading) => !heading) || new Set(headings).size !== headings.length)
    checkNames(headings, cells, RESERVED_HEADINGS);
  return headings;
}

/**
 * The rows below the header that have a value, numbered as in the table.
 * @throws {ProjectFormatError} When there is none, or a row's length differs from the header's.
 * @throws {ImportRefusedError} When there are more than 20,000.
 */
function checkedDataRows(cells: readonly (readonly Cell[])[], columnCount: number): NumberedRow[] {
  const rows = cells
    .map((row, index) => ({ cells: row, number: index + 1 }))
    .slice(1)
    .filter((row) => row.cells.some((cell) => !isEmptyCell(cell)));
  if (!rows.length) throw new ProjectFormatError('Add at least one data row below the headings.');
  if (rows.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  const ragged = rows.find((row) => row.cells.length !== columnCount);
  if (ragged && columnCount === 1 && ragged.cells.length > 1) {
    const message = `Row 1 is the header and has 1 column. Row ${ragged.number} has ${ragged.cells.length} values.`;
    const header = headerBelowTitle(cells, RESERVED_HEADINGS);
    if (header) throw new HeadingError(message, undefined, header);
    throw new ProjectFormatError(`${message} Remove any title rows above the headings.`);
  }
  if (ragged)
    throw new ProjectFormatError(
      `Row ${ragged.number} has ${ragged.cells.length} values and the header has ${columnCount} columns.`,
    );
  return rows;
}

/**
 * Refuses tables whose headings, repeated in every stored row, would grow far past the size limit.
 * @throws {ImportRefusedError} When the rows would pass five times the import size limit.
 */
function checkRepeatedHeadings(headings: readonly string[], data: readonly NumberedRow[]): void {
  const perRow = headings.reduce((sum, heading) => sum + JSON.stringify(heading).length + 3, 0);
  // The cells' text plus one delimiter each stands in for the length of the source text.
  let textLength = 0;
  for (const row of data) {
    for (const cell of row.cells) textLength += String(cell ?? '').length + 1;
  }
  if (data.length * perRow + textLength > EXPANSION_ALLOWANCE * MAX_IMPORT_BYTES)
    throw new ImportRefusedError(
      'Column headings repeated across these rows exceed the document limit. Shorten headings or reduce the data.',
    );
}

/**
 * Reads one column: all-number or all-date Excel cells keep their type, and anything else,
 * including a mix of typed and text cells, is read from its text.
 * @throws {Error} Only if a value that `readColumn` read fails to read again, which would be
 * a bug in the readers.
 */
function readTableColumn(heading: string, cells: readonly Cell[]): TableColumn {
  const present = cells.filter((cell) => !isEmptyCell(cell));
  const stored = (store: (cell: Cell) => number | string) =>
    cells.map((cell) => (isEmptyCell(cell) ? null : store(cell)));
  if (present.length && present.every((cell) => typeof cell === 'number'))
    return {
      type: 'number',
      format: columnFormat('number'),
      values: stored(Number),
    };
  if (present.length && present.every((cell) => cell instanceof Date))
    return { type: 'date', format: columnFormat('date'), values: stored(cellAsText) };
  const texts = cells.map(cellAsText);
  const { format } = readColumn(heading, texts);
  return {
    type: format.type,
    format,
    values: texts.map((text) => readChosen(text, format, heading)),
  };
}

/**
 * The value of `text` under the format `readColumn` chose for `heading`.
 * @throws {Error} When it does not read, which is a reader bug and not the author's mistake.
 */
function readChosen(text: string, format: ColumnFormat, heading: string): number | string | null {
  const value = readValue(text, format);
  if (value === undefined)
    throw new Error(`Column ${heading} was read as ${format.type} but “${text}” does not read.`);
  return value;
}

function isEmptyCell(cell: Cell | undefined): boolean {
  return cell == null || cell === '';
}

/** A cell as text: Excel dates as ISO (a day when at UTC midnight), booleans as `TRUE` or `FALSE`. */
function cellAsText(cell: Cell): string {
  if (cell == null) return '';
  if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
  if (!(cell instanceof Date)) return String(cell);
  const iso = cell.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
}

/** `_rowId`, with an underscore added for as long as a heading already takes the name. */
function identityKey(headings: readonly string[]): string {
  let key = IDENTITY_KEY;
  while (headings.includes(key)) key = `_${key}`;
  return key;
}
