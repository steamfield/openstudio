/** Turns a columnar OpenData query result into the rows a chart imports. */

import type { ImportedData } from '@openstudio/core/document';
import type { QueryResult } from './client';

/**
 * Reads `result` through the delimited importer, so its columns get the same typing as a paste.
 * @throws {ImportRefusedError} When the result has no rows or exceeds the import limits.
 */
export function importedFromResult(result: QueryResult): ImportedData {
  throw new Error(`not implemented: importedFromResult(${result.columns.length})`);
}
