/** Reads a chart handoff separately from a Studio project or a raw drawing. */
import { checkImportSize, sameJson } from '../document';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { parseProject, type StudioProject } from '../project';
import { isQueryParam } from '../project-format/data-origin';
import { isPlainObject, isPlainObjectList, isStringList } from '../project-format/fields';
import { outlineQuery } from './query-outline';

/** Only approved drawing content goes in the project. Review metadata is transient. */
export interface ChartSnapshot {
  project: StudioProject;
  datasets: string[];
  filters: string[];
  limit?: number;
  completeness: 'unknown' | 'complete';
}

/**
 * Reads a pasted OpenData chart result (`{ spec, data, sql, rowCount, … }`) into a reviewable
 * snapshot: the combined drawing validated through {@link parseProject}, the datasets its query
 * reads for the review panel, and whether the result claims to be complete. The query, its
 * parameters, the result reference and every other wrapper field stay out of the project; only the
 * approved spec and rows are saved. Dataset names are for transient preview, never for the document.
 *
 * Returns undefined for other input — an ordinary Studio project, a raw OpenChart spec, non-JSON
 * text, or JSON that is not a chart result — which ordinary import handles instead. A recognized
 * chart result that cannot be used is refused.
 * @throws ImportRefusedError when the result is truncated, holds fewer rows than it returned, or
 * passes an import limit.
 * @throws ProjectFormatError when the result has no rows, disagrees with its own data, carries a
 * cell that is not a scalar, or fails spec validation.
 */
export function chartSnapshot(text: string): ChartSnapshot | undefined {
  const value = parseJson(text);
  if (!isChartResult(value)) return undefined;

  checkImportSize(text);
  const { spec, data } = value;
  checkDrawing(spec);
  if (!isPlainObjectList(data) || data.length === 0)
    throw new ProjectFormatError('This OpenData chart result has no rows to import.');
  if (spec.data !== undefined && !sameJson(spec.data, data))
    throw new ProjectFormatError(
      'This chart result’s spec and data disagree. Re-export the result and try again.',
    );
  checkCells(data);
  const completeness = completenessOf(value, data.length);

  // Pass only the drawing and its rows to normal import. Keep the wrapper out of the project.
  const project = parseProject(JSON.stringify({ ...spec, data }));
  const params = value.sql_params;
  const query =
    typeof value.sql === 'string'
      ? outlineQuery(
          value.sql,
          Array.isArray(params) && params.every(isQueryParam) ? params : undefined,
        )
      : undefined;
  return {
    project,
    datasets: query?.sources.length ? query.sources : datasetsOf(value),
    filters: query?.filters ?? [],
    limit: query?.limit,
    completeness,
  };
}

/** The text as JSON, ignoring a leading byte-order mark; undefined when it does not parse. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    // Invalid JSON is not a chart result; ordinary import reports the parse error if it needs to.
    return undefined;
  }
}

/**
 * Studio projects and raw drawings take precedence, even if they carry a spec extension.
 * A chart result pairs a nested drawing with rows or an explicit chart view tag.
 */
function isChartResult(
  value: unknown,
): value is Record<string, unknown> & { spec: Record<string, unknown> } {
  return (
    isPlainObject(value) &&
    value.format !== 'openchart-studio' &&
    !('mark' in value) &&
    !('type' in value) &&
    ('data' in value || value._view === 'chart') &&
    isPlainObject(value.spec)
  );
}

/**
 * Checks every cell is text, a finite number, a boolean or null.
 * @throws {ProjectFormatError} naming the column, when a cell is a nested value or a non-finite number.
 */
function checkCells(rows: Record<string, unknown>[]): void {
  for (const row of rows) {
    for (const [column, cell] of Object.entries(row)) {
      if (cell === null || typeof cell === 'string' || typeof cell === 'boolean') continue;
      if (typeof cell === 'number') {
        if (!Number.isFinite(cell))
          throw new ProjectFormatError(`The “${column}” column has a number that is not finite.`);
        continue;
      }
      throw new ProjectFormatError(
        `The “${column}” column has a value that is not text, a number, true, false or null.`,
      );
    }
  }
}

/**
 * How complete the result claims to be, refusing one that says it is truncated or carries fewer
 * rows than its query returned. Only an explicit `truncated: false` asserts completeness; the live
 * tool gives no such assurance, so an ordinary result is unknown.
 * @throws {ImportRefusedError} when the result is truncated or short of its returned rows.
 * @throws {ProjectFormatError} when a declared row count disagrees with the rows present.
 */
function completenessOf(value: Record<string, unknown>, rowCount: number): 'unknown' | 'complete' {
  const { truncated, rowCount: declared, originalRowCount } = value;
  if (truncated !== undefined && typeof truncated !== 'boolean')
    throw new ProjectFormatError('The chart result’s truncated flag must be true or false.');
  if (truncated === true)
    throw new ImportRefusedError(
      'This OpenData chart result is marked as truncated. Re-run the query without a row limit before importing.',
    );
  if (declared !== undefined && declared !== rowCount)
    throw new ProjectFormatError(
      `This chart result reports ${describeCount(declared)} rows but carries ${rowCount}.`,
    );
  if (originalRowCount !== undefined && originalRowCount !== rowCount)
    throw new ImportRefusedError(
      `This chart result returned ${describeCount(originalRowCount)} rows but carries only ${rowCount}. Re-run the query without a row limit.`,
    );
  return truncated === false ? 'complete' : 'unknown';
}

/** A declared count for a refusal message: the number, or its type when it is not one. */
function describeCount(value: unknown): string {
  return typeof value === 'number' ? String(value) : `a ${typeof value}`;
}

/** A result may supply dataset names even when its SQL is missing or opaque. */
function datasetsOf(value: Record<string, unknown>): string[] {
  if (typeof value.dataset === 'string' && value.dataset.trim()) return [value.dataset];
  if (isStringList(value.datasets)) return value.datasets.filter((name) => name.trim() !== '');
  return [];
}

// OpenChart preserves extension keys. Check the drawing and credit separately from the
// wrapper so a misplaced origin or key cannot travel to a reader with the spec.
const PRIVATE_FIELD =
  /^(?:sql|sql_?params|resultRef|dataOrigin|api[_-]?key|(?:access[_-]?)?token|authorization|password|credentials)$/i;

function checkDrawing(spec: Record<string, unknown>): void {
  if (spec.format === 'openchart-studio')
    throw new ProjectFormatError('Paste the Studio project on its own, outside the chart result.');
  const chrome = isPlainObject(spec.chrome) ? spec.chrome : {};
  const source = isPlainObject(chrome.source) ? chrome.source : {};
  // Field names and row keys belong to the dataset, even when a column is named “token”.
  const pending: unknown[] = [spec];
  while (pending.length) {
    const record = pending.pop();
    if (!record || typeof record !== 'object') continue;
    for (const [key, child] of Object.entries(record)) {
      if (record === spec && key === 'data') continue;
      if (record !== spec.fields && PRIVATE_FIELD.test(key))
        throw new ProjectFormatError(
          'Remove query details and credentials from the drawing before importing.',
        );
      if (child && typeof child === 'object') pending.push(child);
    }
  }
  if (typeof source.href !== 'string') return;
  const message = 'Use a public HTTP or HTTPS source link without credentials.';
  let url: URL;
  try {
    url = new URL(source.href);
  } catch (cause) {
    throw new ProjectFormatError(message, { cause });
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    [...url.searchParams.keys()].some((key) => PRIVATE_FIELD.test(key))
  )
    throw new ProjectFormatError(message);
}
