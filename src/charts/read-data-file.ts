/**
 * Turns a dropped or chosen data file into what an import reads: the text of a CSV, TSV or JSON
 * file, or the sheets of an Excel workbook. Lane 3/d implements it.
 */

import type { WorkbookSheet } from './xlsx';

/** A data file's contents: text to import as delimited data or JSON, or a workbook's sheets. */
export type DataFile =
  | { kind: 'text'; text: string }
  | { kind: 'workbook'; sheets: WorkbookSheet[] };

/**
 * The contents of `file`, read as a workbook when it is an .xlsx file and as text otherwise.
 * @throws {ImportRefusedError} With `limitMessage('file', file.size, rows)` for a data file over
 * 5 MB, and with the workbook refusals of `readWorkbook`.
 * @throws {Error} "not implemented" until lane 3/d.
 */
export async function readDataFile(_file: File): Promise<DataFile> {
  throw new Error('not implemented: readDataFile (lane 3/d)');
}
