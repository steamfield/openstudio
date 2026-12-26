/**
 * The `columnar` data input: an OpenData query result passed through unchanged. It is checked
 * here, in fixed words that never echo a submitted value, and then imported by core's shared
 * converter. Integer years get the same reading as a year column in CSV.
 */

import { withIntegerYears } from '@openstudio/core/chart-link/linked-years';
import type { ImportedData } from '@openstudio/core/document';
import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { isPlainObject } from '@openstudio/core/project-format/fields';

/**
 * Metadata on a query_sql response. Accept it for direct handoff and ignore it. A chart keeps its
 * query only when the caller sends it as `origin`, because the SQL is saved in the chart file.
 */
export const QUERY_METADATA = [
  '_view',
  'sql',
  'sql_params',
  'description',
  'summary',
  'provider',
  'dataset',
  'sources',
  'caveats',
  'executionTimeMs',
  'execution_time_ms',
  'resultRef',
] as const;

const NO_ROWS =
  'The result has no rows. Check the query’s filters and send a result with at least one row.';

/** The keys an OpenData result carries that this input accepts. */
const COLUMNAR_KEYS = new Set([
  ...QUERY_METADATA,
  'columns',
  'rows',
  'types',
  'row_count',
  'rowCount',
  'truncated',
  'warnings',
]);

/** The sources a new chart can start from. */
export const DATA_SOURCE_MESSAGE = 'Supply exactly one of csv, rows, columnar or spec.';

/** Replacement takes rows only, leaving the existing drawing in place. */
export const REPLACEMENT_SOURCE_MESSAGE = 'Supply exactly one of csv, rows or columnar.';

const SHAPE_MESSAGE =
  'Supply columnar as the query result unchanged: { columns, rows, types, rowCount, truncated }, with columns a list of names and rows a list of arrays.';
const REDUCE_ADVICE =
  'Reduce it in the query instead of cutting it with LIMIT: group by the categories the chart shows, or bucket time per series (for example date_trunc by week or month) and keep each bucket’s min and max beside its value so peaks survive.';

/** Whether exactly one source for a new chart is present. */
export function suppliesOneSource(input: Record<string, unknown>): boolean {
  return ['csv', 'rows', 'columnar', 'spec'].filter((key) => input[key] !== undefined).length === 1;
}

/** Whether exactly one tabular source is present for a replacement. */
export function suppliesReplacement(input: Record<string, unknown>): boolean {
  return input.spec === undefined && suppliesOneSource(input);
}

/** The first correction for a columnar input, or undefined when it can be imported. */
export function columnarProblem(value: unknown): string | undefined {
  if (!isPlainObject(value) || !Object.keys(value).every((key) => COLUMNAR_KEYS.has(key)))
    return SHAPE_MESSAGE;
  const { columns, rows } = value;
  if (!isTextList(columns) || !columns.length || !Array.isArray(rows)) return SHAPE_MESSAGE;
  return (
    completenessProblem(value, rows) ?? metadataProblem(value, columns) ?? rowProblem(rows, columns)
  );
}

/**
 * The imported table for a columnar input.
 * @throws {ImportRefusedError} When `columnarProblem` finds a problem, or the importer refuses the
 * table (a reserved heading, over 5 MB).
 */
export function importedFromColumnar(value: unknown): ImportedData {
  const problem = columnarProblem(value);
  if (problem) throw new ImportRefusedError(problem);
  const { columns, rows, types } = value as {
    columns: string[];
    rows: unknown[][];
    types?: string[];
  };
  try {
    return importedFromResult(withIntegerYears({ columns, rows, types }));
  } catch (error) {
    if (
      error instanceof ImportRefusedError &&
      error.message === 'Choose a document smaller than 5 MB.'
    )
      throw new ImportRefusedError(`${error.message} ${REDUCE_ADVICE}`);
    throw error;
  }
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** Refuses a result that is empty, too long or cut short, before any row is read. */
function completenessProblem(value: Record<string, unknown>, rows: unknown[]): string | undefined {
  if (!rows.length) return NO_ROWS;
  if (rows.length > MAX_IMPORT_ROWS) return `Studio accepts up to 20,000 rows. ${REDUCE_ADVICE}`;
  if (value.truncated !== undefined && typeof value.truncated !== 'boolean') return SHAPE_MESSAGE;
  if (value.truncated) return `This result was truncated, so rows are missing. ${REDUCE_ADVICE}`;
  const counts = [value.row_count, value.rowCount].filter((count) => count !== undefined);
  if (counts.some((count) => count !== rows.length))
    return 'row_count and rowCount must equal the number of rows sent. Send the complete result as the query returned it.';
  return undefined;
}

/** Refuses headings that would collide or vanish, and types or warnings of the wrong shape. */
function metadataProblem(value: Record<string, unknown>, columns: string[]): string | undefined {
  const headings = columns.map((name) => name.trim());
  if (headings.some((heading) => !heading) || new Set(headings).size !== headings.length)
    return 'Give every column a distinct, nonempty name in the query, for example with AS.';
  if (
    value.types !== undefined &&
    (!isTextList(value.types) || value.types.length !== columns.length)
  )
    return 'Supply one type name per column, in column order, or omit types.';
  if (value.warnings !== undefined && !isTextList(value.warnings))
    return 'Supply warnings as a list of text, or omit them.';
  return undefined;
}

/** Refuses the first row that is not an array of one scalar per column. */
function rowProblem(rows: unknown[], columns: string[]): string | undefined {
  let nonempty = false;
  for (const [index, row] of rows.entries()) {
    if (!Array.isArray(row) || row.length !== columns.length)
      return `Row ${index + 1} does not have one value per column (${columns.length}). Send each row as an array in column order.`;
    if (!row.every(isScalar))
      return `Row ${index + 1} has a value that is not text, a finite number, a boolean or null. Cast nested values to text in the query.`;
    nonempty ||= row.some((value) => value !== null && value !== '');
  }
  return nonempty ? undefined : NO_ROWS;
}

function isScalar(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}
