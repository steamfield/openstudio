/**
 * What the landing page's agents demo needs from core beyond `studio-demo.ts`:
 * the empty chart a public-data search starts from, the `data.importOpenData`
 * call the reader's "Use this data" press makes, and the assistant's naming
 * rules (the Undo label prefix, provider-safe tool names and the operations the
 * assistant may never call). Kept beside `studio-demo.ts` so the seam stays the
 * only place the site imports `@openstudio/*` (see site-boundary.test.ts).
 */
import { ASSISTANT_LABEL_PREFIX } from '@openstudio/core/assistant/labels';
import { toolName, WONT_EXPOSE } from '@openstudio/core/assistant/tools';
import type { Cell } from '@openstudio/core/document';
import { tableFromCells } from '@openstudio/core/import/table';
import { pendingTableProject } from '@openstudio/core/new-chart';
import type { OperationName } from '@openstudio/core/operations/types';
import type { OperationCall, StudioProject } from './studio-demo';

export { ASSISTANT_LABEL_PREFIX, WONT_EXPOSE };
export type { OperationName };

/** An OpenData query result as the data plan shows it: column names, then rows in that order. */
export interface OpenDataResult {
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
}

/** What the reader accepts with "Use this data": the plan, its rows and the credit line. */
export interface OpenDataPlan {
  /** The data plan's title. */
  title: string;
  /** `provider/dataset`, as the query names it. */
  dataset: string;
  sql: string;
  /** The dataset's page on OpenData. */
  url: string;
  /** When the rows were fetched, as an ISO 8601 timestamp. */
  retrievedAt: string;
  /** The source line the import writes, as the editor credits the dataset. */
  credit: string;
  result: OpenDataResult;
}

/**
 * The table a public-data search starts, titled `title`, before its rows arrive:
 * the same project the editor opens for a search result.
 */
export function pendingChart(title: string): StudioProject {
  return pendingTableProject(title);
}

/**
 * The `data.importOpenData` call the editor makes when the reader presses "Use
 * this data" on `plan`. Row identities count up from `row-1`, so the imported
 * project is the same every time it is built.
 * @throws {ImportRefusedError} When the rows have empty or repeated headings, or are over a limit.
 * @throws {ProjectFormatError} When there is no row or a row is ragged.
 */
export function openDataImportCall(plan: OpenDataPlan): OperationCall {
  let next = 0;
  const imported = tableFromCells([plan.result.columns, ...plan.result.rows], () => {
    next += 1;
    return `row-${next}`;
  });
  return {
    name: 'data.importOpenData',
    input: {
      imported,
      mapping: {},
      origin: {
        kind: 'opendata',
        title: plan.title,
        datasets: [plan.dataset],
        sql: plan.sql,
        params: [],
        retrievedAt: plan.retrievedAt,
        url: plan.url,
      },
      credit: { text: plan.credit, href: plan.url },
    },
  };
}

/** The name a model calls `operation` by (`colors.setHighlight` is `colors_setHighlight`). */
export function assistantToolName(operation: OperationName): string {
  return toolName(operation);
}
