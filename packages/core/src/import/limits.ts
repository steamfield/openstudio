/**
 * The import limits every source shares: 5 MB of text and 20,000 rows. They sit in their own
 * module so the delimited-import entry point and the table builder can both use them without
 * importing each other.
 */

import { ImportRefusedError } from '../errors';

/** The size limit on imported text in bytes. */
export const MAX_IMPORT_BYTES = 5_000_000;
/** The row limit on imported data. */
export const MAX_IMPORT_ROWS = 20_000;

const COUNT = new Intl.NumberFormat('en-US');
const MEGABYTES = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/**
 * Applies the same limit to files, pasted text, JSON, and recovered drafts.
 * @throws {ImportRefusedError} When the source exceeds the import size limit.
 */
export function checkImportSize(text: string): void {
  if (new Blob([text]).size > MAX_IMPORT_BYTES)
    throw new ImportRefusedError('Choose a document smaller than 5 MB.');
}

/** `bytes` in megabytes, rounded up to one decimal so a file just over 5 MB never reads as 5. */
function megabytes(bytes: number): string {
  return `${MEGABYTES.format(Math.ceil(bytes / 100_000) / 10)} MB`;
}

/** `rows` to two significant digits, since a file's rows are only counted from its line breaks. */
function aboutRows(rows: number): string {
  if (rows < 100) return COUNT.format(rows);
  const step = 10 ** (Math.floor(Math.log10(rows)) - 1);
  return COUNT.format(Math.round(rows / step) * step);
}

/**
 * The sentence for a data file or a workbook sheet over a limit. A file names its size and about
 * how many rows it has: "This file is 7.2 MB and has about 48,000 rows. Studio accepts up to 5 MB
 * and 20,000 rows." With `bytes` null the size is left out. A sheet names its exact row count and
 * ignores `bytes`: "This sheet has 48,112 rows. Studio accepts up to 20,000 rows."
 * @throws Never.
 */
export function limitMessage(what: 'file' | 'sheet', bytes: number | null, rows: number): string {
  if (what === 'sheet')
    return `This sheet has ${COUNT.format(rows)} rows. Studio accepts up to 20,000 rows.`;
  const size = bytes === null ? '' : ` is ${megabytes(bytes)} and`;
  return `This file${size} has about ${aboutRows(rows)} ${rows === 1 ? 'row' : 'rows'}. Studio accepts up to 5 MB and 20,000 rows.`;
}
