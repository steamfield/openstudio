/**
 * Resolves the selected table column against the current spec, and follows it through a move or a
 * hide. Reads the spec only. Pure.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableColumnSelection } from './state';

/**
 * The selected column's index in `spec`: `index` when `columns[index].key === field`; otherwise
 * the index of the only column showing `field` (after an undo or redo moved it); otherwise null,
 * which closes the settings.
 */
export function selectedColumnIndex(
  _spec: TableSpec,
  _selection: TableColumnSelection | null,
): number | null {
  // Scaffold: no column opens until 3/a lands, so Refine keeps working for 3/b's tests.
  return null;
}

/** The selection after moving the column at `from` to `to`; follows the selected column wherever it lands. */
export function selectionAfterMove(
  _selection: TableColumnSelection | null,
  _from: number,
  _to: number,
): TableColumnSelection | null {
  throw new Error('not implemented');
}

/** The selection after hiding the column at `index`: null when it was the selected one, else the shifted index. */
export function selectionAfterHide(
  _selection: TableColumnSelection | null,
  _index: number,
): TableColumnSelection | null {
  throw new Error('not implemented');
}
