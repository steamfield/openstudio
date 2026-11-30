/**
 * Copy, paste and clear between the Data grid and spreadsheets, as tab-separated text through
 * d3-dsv: a range to the text a copy puts on the clipboard, pasted text to the `data.setCells`
 * call that writes it, and a range to the call that empties it. Pure; `DataGrid` wires them to
 * native `copy` and `paste` events and the Delete key.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { tsvFormatRows, tsvParseRows } from 'd3-dsv';
import { shownText } from '../grid';
import { bounds } from './selection';
import type { CellAddress, CellRange, GridColumn } from './types';

/**
 * The TSV of the cells `range` covers, each as the grid shows it (`cellText` in its column's
 * format, such as "1.234,5"), hidden columns included. One cell gives its text alone.
 * @throws Never.
 */
export function rangeText(
  rows: readonly DataRow[],
  columns: readonly GridColumn[],
  range: CellRange,
): string {
  const { top, left, bottom, right } = bounds(range);
  const shown = columns.slice(left, right + 1);
  return tsvFormatRows(
    rows.slice(top, bottom + 1).map((row) => shown.map((column) => shownText(row, column))),
  );
}

/** Pasted text as rows of cells: Excel's `\r\n` lines read as `\n`, and one trailing line break dropped. */
function pastedCells(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  // A blank line is a row of one empty cell, since `data.setCells` takes no empty rows.
  return tsvParseRows(lines).map((row) => (row.length > 0 ? row : ['']));
}

/**
 * The `data.setCells` call that writes pasted `text` (TSV or Excel's `\r\n` lines, with a
 * trailing line break ignored) with its top left at `at`, the row as a source index and the
 * column as its source name. `rows` is not needed: rows past the end are `data.setCells`'s to add.
 * @throws {RangeError} When `at.column` is not one of `columns`.
 */
export function pasteCall(
  text: string,
  at: CellAddress,
  _rows: readonly DataRow[],
  columns: readonly GridColumn[],
): TypedOperationCall {
  return setCellsCall(at, columns, pastedCells(text));
}

/**
 * The `data.setCells` call that empties every cell `range` covers ("Clear 4 cells").
 * @throws {RangeError} When the range starts outside `columns`.
 */
export function clearCall(range: CellRange, columns: readonly GridColumn[]): TypedOperationCall {
  const { top, left, bottom, right } = bounds(range);
  const cells = Array.from({ length: bottom - top + 1 }, () =>
    Array.from({ length: right - left + 1 }, () => ''),
  );
  return setCellsCall({ row: top, column: left }, columns, cells);
}

/** The `data.setCells` call writing `cells` from the view cell `at`. */
function setCellsCall(
  at: CellAddress,
  columns: readonly GridColumn[],
  cells: string[][],
): TypedOperationCall {
  const column = columns[at.column];
  if (!column) throw new RangeError(`Column ${at.column} is not in the grid.`);
  return { name: 'data.setCells', input: { start: { row: at.row, column: column.key }, cells } };
}
