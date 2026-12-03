/**
 * What the landing page's agents demo needs from core beyond `studio-demo.ts`:
 * the empty chart a public-data search starts from, the `data.importOpenData`
 * call the reader's "Use this data" press makes, and the assistant's naming
 * rules (its Undo labels, provider-safe tool names and the operations the
 * assistant may never call). Kept beside `studio-demo.ts` so the seam stays the
 * only place the site imports `@openstudio/*` (see site-boundary.test.ts).
 */
import type { DataProposal } from '@openstudio/core/assistant/find-data';
import type { Cell, ImportedData } from '@openstudio/core/document';
import { tableFromCells } from '@openstudio/core/import/table';

export { assistantReplyLabel, pickedCandidateLabel } from '@openstudio/core/assistant/labels';
export { toolName as assistantToolName, WONT_EXPOSE } from '@openstudio/core/assistant/tools';
export { pendingTableProject as pendingChart } from '@openstudio/core/new-chart';
export { openDataImportCall } from '@openstudio/core/opendata/import-call';
export type { OperationName } from '@openstudio/core/operations/types';
export type { DataProposal };

/** An OpenData query result as the data plan shows it: column names, then rows in that order. */
export interface OpenDataResult {
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
}

/**
 * `result` as the editor imports it, with row identities counting up from
 * `row-1` so the imported project is the same every time it is built.
 * @throws {ImportRefusedError} When the rows have empty or repeated headings, or are over a limit.
 * @throws {ProjectFormatError} When there is no row or a row is ragged.
 */
export function importedResult(result: OpenDataResult): ImportedData {
  let next = 0;
  return tableFromCells([result.columns, ...result.rows], () => {
    next += 1;
    return `row-${next}`;
  });
}
