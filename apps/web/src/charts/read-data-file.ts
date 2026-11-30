/**
 * Turns a dropped or chosen data file into what an import reads: the text of a CSV, TSV or JSON
 * file, or the sheets of an Excel workbook. A data file over the 5 MB import limit is refused here
 * with its size and about how many rows it has; JSON keeps the project limits its importer checks.
 */

import { ImportRefusedError } from '@openstudio/core/errors';
import { limitMessage, MAX_IMPORT_BYTES } from '@openstudio/core/import/limits';
import { isJsonDocument } from '@openstudio/core/new-chart';
import { readSheets, readWorkbook, type WorkbookSheet } from './xlsx';

/** A data file's contents: text to import as delimited data or JSON, or a workbook's sheets. */
export type DataFile =
  | { kind: 'text'; text: string }
  | { kind: 'workbook'; sheets: WorkbookSheet[] };

/** The media type browsers give an .xlsx file. */
export const XLSX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Whether `file` is an Excel workbook, by its extension or media type. */
export function isWorkbookFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.xlsx') || file.type === XLSX_MEDIA_TYPE;
}

const UNREADABLE = 'The file could not be read. Try choosing it again.';

/**
 * The result of `read`, a browser read of a file's contents.
 * @throws {ImportRefusedError} When the browser cannot read the file, with its failure as `cause`.
 */
async function fileContents<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (cause) {
    throw new ImportRefusedError(UNREADABLE, { cause });
  }
}

/** The rows in delimited `text`, counted from its line breaks, with no trailing empty line. */
function lineCount(text: string): number {
  const lines = text.split(/\r\n|\n|\r/);
  return lines.at(-1) === '' ? lines.length - 1 : lines.length;
}

/**
 * The text of `file`, refused when it is delimited data over 5 MB.
 * @throws {ImportRefusedError} With the file sentence from `limitMessage`, or when the file
 * cannot be read.
 */
async function readTextFile(file: File): Promise<DataFile> {
  const text = await fileContents(() => file.text());
  if (file.size > MAX_IMPORT_BYTES && !isJsonDocument(text))
    throw new ImportRefusedError(limitMessage('file', file.size, lineCount(text)));
  return { kind: 'text', text };
}

/**
 * The sheets of the workbook `file`, refused with the file sentence when it is over 5 MB.
 * @throws {ImportRefusedError} With the file sentence from `limitMessage`, or a refusal of
 * `readWorkbook`.
 */
async function readWorkbookFile(file: File): Promise<DataFile> {
  const bytes = await fileContents(() => file.arrayBuffer());
  if (file.size <= MAX_IMPORT_BYTES)
    return { kind: 'workbook', sheets: (await readWorkbook(bytes)).sheets };
  const rows = Math.max(...(await readSheets(bytes)).map((sheet) => sheet.cells.length));
  throw new ImportRefusedError(limitMessage('file', file.size, rows));
}

/**
 * The contents of `file`, read as a workbook when it is an .xlsx file and as text otherwise.
 * @throws {ImportRefusedError} With `limitMessage('file', file.size, rows)` for a data file over
 * 5 MB, "The file could not be read. Try choosing it again." when the browser cannot read it,
 * and with the workbook refusals of `readWorkbook`.
 */
export function readDataFile(file: File): Promise<DataFile> {
  return isWorkbookFile(file) ? readWorkbookFile(file) : readTextFile(file);
}
