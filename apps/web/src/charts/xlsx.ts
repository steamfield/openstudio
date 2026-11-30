/**
 * Reads Excel workbooks (.xlsx) into cells. The only module that imports `read-excel-file`
 * (its `/universal` entry), and only with a dynamic `import()`, so the reader is a separate
 * chunk that loads when someone opens a workbook.
 */

import { ImportRefusedError } from '@openstudio/core/errors';
import { limitMessage, MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import type { Cell } from '@openstudio/core/import/types';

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

type Reader = typeof import('read-excel-file/universal');

const NOT_A_WORKBOOK =
  'This file is not an Excel workbook. Choose an .xlsx file, or save it as one first.';
const NO_ROWS = 'This workbook has no rows to import.';
const READER_UNAVAILABLE = 'The Excel reader could not load. Check the connection and try again.';

/**
 * The reader module, loaded on first use.
 * @throws {ImportRefusedError} When the chunk fails to load, with the failure as `cause`.
 */
async function loadReader(): Promise<Reader> {
  try {
    return await import('read-excel-file/universal');
  } catch (cause) {
    // Logged here because callers show only the sentence, and this is the one place that knows.
    console.error('Could not load the Excel reader.', cause);
    throw new ImportRefusedError(READER_UNAVAILABLE, { cause });
  }
}

/** Whether `error` is the reader saying the bytes are not a readable .xlsx workbook. */
function isUnreadableInput(reader: Reader, error: unknown): boolean {
  return (
    error instanceof reader.InvalidInputError || error instanceof reader.InvalidSpreadsheetError
  );
}

/** One reader cell as an import cell. The reader's types declare dates as the constructor. */
function importCell(value: unknown): Cell {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return value;
  return null;
}

/**
 * Every sheet of the workbook in `bytes`, as Excel typed its cells, with no row checks. Empty
 * sheets are included.
 * @throws {ImportRefusedError} With the not-a-workbook sentence when the bytes are not a
 * workbook, and the reader-unavailable sentence when the reader chunk fails to load.
 */
export async function readSheets(bytes: ArrayBuffer): Promise<WorkbookSheet[]> {
  const reader = await loadReader();
  try {
    const sheets = await reader.default(bytes);
    return sheets.map(({ sheet, data }) => ({
      name: sheet,
      cells: data.map((row) => row.map(importCell)),
    }));
  } catch (cause) {
    if (isUnreadableInput(reader, cause)) throw new ImportRefusedError(NOT_A_WORKBOOK, { cause });
    throw cause;
  }
}

/**
 * The sheets that have rows, checked against the row limit.
 * @throws {ImportRefusedError} When no sheet has a row, or a sheet has more than 20,000 data rows.
 */
function checkedWorkbook(sheets: WorkbookSheet[]): Workbook {
  const withRows = sheets.filter((sheet) => sheet.cells.length > 0);
  if (!withRows.length) throw new ImportRefusedError(NO_ROWS);
  // The first row is the headings, so a sheet may hold one row more than the data limit.
  const oversized = withRows.find((sheet) => sheet.cells.length - 1 > MAX_IMPORT_ROWS);
  if (oversized) throw new ImportRefusedError(limitMessage('sheet', null, oversized.cells.length));
  return { sheets: withRows };
}

/**
 * The sheets of the workbook in `bytes` that have rows, each with its cells as Excel typed them.
 * @throws {ImportRefusedError} "This file is not an Excel workbook. Choose an .xlsx file, or save
 * it as one first." when the bytes are not a workbook; "This workbook has no rows to import." when
 * no sheet has a row; the sheet sentence from `limitMessage('sheet', …)` for a sheet over 20,000
 * rows; "The Excel reader could not load. Check the connection and try again." when the reader
 * chunk fails to load, keeping the failure as `cause` and logging it once.
 */
export async function readWorkbook(bytes: ArrayBuffer): Promise<Workbook> {
  return checkedWorkbook(await readSheets(bytes));
}
