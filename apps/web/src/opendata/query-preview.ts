/** One preview can supply the worksheet without a second trip to OpenData. */
import type { HostToolOutcome } from '@openstudio/assistant/loop';
import type { PreviewQueryInput } from '@openstudio/core/assistant/find-data';
import type { QueryResult } from './client';

/** Maximum rows shared with the provider. */
export const PREVIEW_ROW_LIMIT = 50;
/** Maximum rows the editor accepts in a public data plan. */
export const IMPORT_ROW_LIMIT = 10_000;
/** The same correction at preview and proposal time. */
export const TOO_MANY_ROWS =
  'This query returns more than 10,000 rows. Aggregate it further (fewer categories, a coarser time grain) and propose again.';

const CHARACTER_LIMIT = 16_000;

/** A complete result or a known oversize query, scoped to one data request. */
export interface Preview {
  key: string;
  retrievedAt: string;
  result: QueryResult;
}

/** Match SQL and typed parameters exactly within this run. */
export function queryKey({ sql, params }: PreviewQueryInput) {
  return JSON.stringify([sql, params]);
}

/** Either a reported total or returned rows can prove the query is too large. */
export function tooLarge(result: QueryResult) {
  return Math.max(result.rows.length, result.rowCount) > IMPORT_ROW_LIMIT;
}

/** Keep valid JSON and whole records, even if the service ignores the requested row limit. */
export function previewForModel(result: QueryResult): HostToolOutcome {
  const { columns, types, rows, warnings, rowCount } = result;
  const shown: unknown[][] = [];
  const reported = Math.max(rowCount, rows.length);
  const guidance = tooLarge(result) ? TOO_MANY_ROWS : undefined;
  let remaining =
    CHARACTER_LIMIT - JSON.stringify({ columns, types, warnings, guidance }).length - 100;
  for (const row of rows.slice(0, PREVIEW_ROW_LIMIT)) {
    remaining -= JSON.stringify(row).length + 1;
    if (remaining < 0) break;
    shown.push(row);
  }
  if (remaining < 0 && !shown.length)
    return {
      ok: false,
      message:
        'This preview is too wide. Select only the chart columns and omit long text or geometry.',
    };
  return {
    ok: true,
    content: JSON.stringify({
      columns,
      types,
      rows: shown,
      truncated: shown.length < rows.length ? true : result.truncated,
      warnings,
      reportedRows: reported > rows.length || remaining < 0 ? reported : undefined,
      guidance,
    }),
  };
}
