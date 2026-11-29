/** A grid of imported cells to typed rows, with how each column was read. */

import type { Cell, ImportedData } from '../document';

/**
 * Turns `cells` (the header row, then data rows) into imported rows. Text cells are read by
 * `readColumn`; typed Excel cells (numbers, dates) keep their type, booleans read as `TRUE` or
 * `FALSE`. Every column gets `columns[name] = { format, importedAs }`, and every row an identity
 * from `id` under `_rowId` (or more underscores when a heading takes that name).
 * @throws {ImportRefusedError} When headings are empty, repeated or reserved
 * ("Give every column a unique, nonempty heading.", "Rename the reserved column heading before
 * importing."), or the data is over a limit ("Studio accepts up to 20,000 rows.", "Choose a
 * document smaller than 5 MB.").
 * @throws {ProjectFormatError} When there is no data row ("Add at least one data row below the
 * headings.") or a row is ragged ("Row 7 has 4 values and the header has 3 columns.").
 */
export function tableFromCells(
  _cells: readonly (readonly Cell[])[],
  _id?: () => string,
): ImportedData {
  throw new Error('not implemented: tableFromCells');
}
