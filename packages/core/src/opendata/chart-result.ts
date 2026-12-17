/** Reads a chart handoff separately from a Studio project or a raw drawing. */
import { sameJson } from '../document';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { parseProject, type StudioProject } from '../project';
import { isPlainObject, isPlainObjectList, isStringList } from '../project-format/fields';
import { outlineQuery } from './query-outline';

/** Only approved drawing content goes in the project. Review metadata is transient. */
export interface ChartSnapshot {
  project: StudioProject;
  datasets: string[];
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

  const { spec, data } = value;
  if (!isPlainObjectList(data) || data.length === 0)
    throw new ProjectFormatError('This OpenData chart result has no rows to import.');
  if (spec.data !== undefined && !sameJson(spec.data, data))
    throw new ProjectFormatError(
      'This chart result’s spec and data disagree. Re-export the result and try again.',
    );
  checkCells(data);
  const completeness = completenessOf(value, data.length);

  // Only the spec and its rows reach normal import: the query, parameters and every other wrapper
  // field are left behind, and spec normalization drops any extras the spec itself carries.
  const project = parseProject(JSON.stringify({ ...spec, data }));
  return { project, datasets: datasetsOf(value), completeness };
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
 * A chart result is a plain object carrying its drawing under `spec`. A raw OpenChart spec keeps
 * `mark`, `encoding` and `data` at the top level with no nested `spec`, and a Studio project is an
 * envelope, so neither is mistaken for one.
 */
function isChartResult(
  value: unknown,
): value is Record<string, unknown> & { spec: Record<string, unknown> } {
  return (
    isPlainObject(value) && value.format !== 'openchart-studio' && isPlainObject(value.spec)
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

/**
 * The datasets the result reads, for the review panel only. Read from the query when it has one,
 * otherwise an explicit `dataset` or `datasets` field, otherwise none.
 */
function datasetsOf(value: Record<string, unknown>): string[] {
  if (typeof value.sql === 'string') {
    const sources = outlineQuery(value.sql).sources;
    if (sources.length) return sources;
  }
  if (typeof value.dataset === 'string' && value.dataset.trim()) return [value.dataset];
  if (isStringList(value.datasets)) return value.datasets.filter((name) => name.trim() !== '');
  return [];
}
