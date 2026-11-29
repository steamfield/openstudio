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

/**
 * Applies the same limit to files, pasted text, JSON, and recovered drafts.
 * @throws {ImportRefusedError} When the source exceeds the import size limit.
 */
export function checkImportSize(text: string): void {
  if (new Blob([text]).size > MAX_IMPORT_BYTES)
    throw new ImportRefusedError('Choose a document smaller than 5 MB.');
}
