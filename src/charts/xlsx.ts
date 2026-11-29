/**
 * Reads Excel workbooks (.xlsx) into cells. The only module that imports `read-excel-file`
 * (its `/universal` entry), and only with a dynamic `import()`, so the reader is a separate
 * chunk that loads when someone opens a workbook. Lane 3/d implements it.
 */

import type { Cell } from '../core/import/types';

/** One sheet of a workbook: its name as Excel shows it, and its cells row by row. */
export interface WorkbookSheet {
  name: string;
  /**
   * Number, date and boolean cells keep their Excel type (`tableFromCells` reads a boolean as
   * `TRUE` or `FALSE`); text cells are strings; empty cells are null.
   */
  cells: Cell[][];
}

/** A workbook's sheets, in the order the workbook lists them. */
export interface Workbook {
  sheets: WorkbookSheet[];
}

/**
 * The sheets of the workbook in `bytes`, each with its cells as Excel typed them.
 * @throws {ImportRefusedError} "This file is not an Excel workbook. Choose an .xlsx file, or save
 * it as one first." when the bytes are not a workbook; "This workbook has no rows to import." when
 * no sheet has a row; the sheet sentence from `limitMessage('sheet', …)` for a sheet over 20,000
 * rows; "The Excel reader could not load. Check the connection and try again." when the reader
 * chunk fails to load, keeping the failure as `cause` and logging it once.
 * @throws {Error} "not implemented" until lane 3/d.
 */
export async function readWorkbook(_bytes: ArrayBuffer): Promise<Workbook> {
  throw new Error('not implemented: readWorkbook (lane 3/d)');
}
