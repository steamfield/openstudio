/**
 * Copy and paste between the Data grid and spreadsheets, as tab-separated text through d3-dsv:
 * a range to the text a copy puts on the clipboard, and pasted text to the `data.setCells` call
 * that writes it. Pure; `DataGrid` wires them to native `copy` and `paste` events. Lane 3/a
 * implements them.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { OperationCall } from '../../../core/operations/types';
import type { CellAddress, CellRange, GridColumn } from './types';

/**
 * The TSV of the cells `range` covers, each as the grid shows it (`cellText` in its column's
 * format, such as "1.234,5"), hidden columns included. One cell gives its text alone.
 * @throws {Error} "not implemented" until lane 3/a.
 */
export function rangeText(
  _rows: readonly DataRow[],
  _columns: readonly GridColumn[],
  _range: CellRange,
): string {
  throw new Error('not implemented: rangeText (lane 3/a)');
}

/**
 * The `data.setCells` call that writes pasted `text` (TSV or Excel's `\r\n` lines, with a
 * trailing line break ignored) with its top left at `at`, the row as a source index and the
 * column as its source name.
 * @throws {Error} "not implemented" until lane 3/a.
 */
export function pasteCall(
  _text: string,
  _at: CellAddress,
  _rows: readonly DataRow[],
  _columns: readonly GridColumn[],
): OperationCall {
  throw new Error('not implemented: pasteCall (lane 3/a)');
}
