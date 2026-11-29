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
  spec: TableSpec,
  selection: TableColumnSelection | null,
): number | null {
  if (!selection) return null;
  if (spec.columns[selection.index]?.key === selection.field) return selection.index;
  const showing = spec.columns.flatMap((column, index) =>
    column.key === selection.field ? [index] : [],
  );
  return showing.length === 1 ? showing[0] : null;
}

/** The index a column at `index` ends at after the column at `from` moves to `to`. */
function indexAfterMove(index: number, from: number, to: number): number {
  if (index === from) return to;
  if (from < index && to >= index) return index - 1;
  if (from > index && to <= index) return index + 1;
  return index;
}

/** The selection after moving the column at `from` to `to`; follows the selected column wherever it lands. */
export function selectionAfterMove(
  selection: TableColumnSelection | null,
  from: number,
  to: number,
): TableColumnSelection | null {
  if (!selection) return null;
  const index = indexAfterMove(selection.index, from, to);
  return index === selection.index ? selection : { ...selection, index };
}

/** The selection after hiding the column at `index`: null when it was the selected one, else the shifted index. */
export function selectionAfterHide(
  selection: TableColumnSelection | null,
  index: number,
): TableColumnSelection | null {
  if (!selection || selection.index === index) return null;
  return selection.index > index ? { ...selection, index: selection.index - 1 } : selection;
}
