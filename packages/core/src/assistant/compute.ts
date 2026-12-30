/** Executes read-only computations while tracking each step's columns, types and source lineage. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { type FieldType, fieldType } from '../document';
import { OperationInputError, RowsWithheldError } from '../operations/types';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { sortRows } from '../recipe/sort';
import { type ParsedTransform, TRANSFORM_KEYS } from '../recipe/transform-parse';
import { columnsAfterTransform, transformReads, transformWrites } from '../recipe/transforms';
import { mapOf } from '../spec-kind';
import { parseComputeInput } from './compute-parse';
import { withheldColumns } from './withheld';

/** Public computation parser, retained at the original entry point. */
export { parseComputeInput } from './compute-parse';
/** Public computation schema, retained at the original entry point. */
export { COMPUTE_TOOL } from './compute-schema';

/** OpenChart transform kinds accepted by `compute_rows`. */
export type ComputeTransform = ParsedTransform;

/** Validated input to `computeRows`. */
export interface ComputeInput {
  table?: 'rows' | 'points';
  transforms: ComputeTransform[];
  sort?: { field: string; order: 'ascending' | 'descending' }[];
  columns?: string[];
  limit?: number;
}

/** Bounded table returned to the model by `computeRows`. */
export interface ComputeResult {
  columns: string[];
  rows: DataRow[];
  totalRows: number;
  truncated: boolean;
  /** Computed output names mapped to their original source column; counts have no source. */
  sources?: Record<string, string>;
}

/** Maximum rows and columns returned by `computeRows`. */
export const COMPUTE_LIMITS: { readonly rows: 50; readonly columns: 20 } = {
  rows: 50,
  columns: 20,
};

interface Column {
  type: FieldType;
  source?: string;
  computed?: true;
}
const AVAILABLE_LIMIT = 12;

interface Reference {
  field: string;
  path: string;
  numeric?: boolean;
  numericOrDate?: boolean;
}
function columnsAfter(
  columns: Map<string, Column>,
  step: ComputeTransform,
  rows: DataRow[],
): Map<string, Column> {
  const names = columnsAfterTransform(new Set(columns.keys()), step);
  const written = new Map<string, Column>();
  for (const output of transformWrites(step)) {
    const parent = output.field === undefined ? undefined : columns.get(output.field);
    const type =
      output.type ?? (rows.length ? fieldType(rows, output.name) : (parent?.type ?? 'text'));
    written.set(output.name, {
      type,
      computed: true,
      ...(parent?.source === undefined ? {} : { source: parent.source }),
    });
  }
  const next = new Map<string, Column>();
  for (const name of names) {
    const column = written.get(name) ?? columns.get(name);
    if (column) next.set(name, column);
  }
  return next;
}

// OpenChart accepts finite numbers and nonblank numeric strings in numeric aggregates.
function usableNumber(value: unknown): boolean {
  return typeof value === 'number'
    ? Number.isFinite(value)
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
}

function checkPrivateStep(step: ComputeTransform, rows: DataRow[], sourceCount: number): void {
  if ('filter' in step || 'calculate' in step || 'timeUnit' in step || 'bin' in step) return;
  if (!('aggregate' in step)) {
    const name = TRANSFORM_KEYS.find((key) => key in step);
    throw new RowsWithheldError(
      `Rows are not sent for this chart, so ${name} must follow the first aggregate step.`,
    );
  }
  // The difference between this total and the whole table would give the missing value.
  if (rows.length > 0 && sourceCount - rows.length === 1)
    throw new RowsWithheldError(
      'Rows are not sent for this chart, so filters cannot leave out exactly one row before the first aggregate step.',
    );
  // Match OpenChart's group key, including the distinction between null and a missing field.
  const groups = Map.groupBy(rows, (row) =>
    JSON.stringify(step.groupby.map((field) => [typeof row[field], row[field] ?? null])),
  );
  for (const group of groups.values()) {
    if (group.length < 2)
      throw new RowsWithheldError(
        'Rows are not sent for this chart, so each group must combine at least two rows. Group by fewer columns.',
      );
    for (const { field, op } of step.aggregate) {
      // Both count and distinct include rows with missing values.
      if (op === 'count' || op === 'distinct') continue;
      let usable = 0;
      for (const row of group) {
        if (usableNumber(row[field])) usable++;
        if (usable === 2) break;
      }
      if (usable === 1)
        throw new RowsWithheldError(
          `Rows are not sent for this chart, so a group cannot use just one number from “${field}”. Group by fewer columns.`,
        );
    }
  }
}

function checkOutputs(step: ComputeTransform, path: string, withheld: Set<string>): void {
  for (const { name } of transformWrites(step))
    if (withheld.has(name))
      throw new OperationInputError(
        `“${path}” writes column “${name}”, which is not sent to the assistant. Choose another name.`,
      );
}

function checkReferences(
  required: Reference[],
  columns: Map<string, Column>,
  withheld: Set<string>,
): void {
  for (const { field, path, numeric, numericOrDate } of required) {
    if (withheld.has(field))
      throw new OperationInputError(
        `“${path}” names column “${field}”, which is not sent to the assistant.`,
      );
    const column = columns.get(field);
    if (!column) {
      const available = [...columns.keys()];
      const suggestions = available.slice(0, AVAILABLE_LIMIT).join(', ') || '(none)';
      const capped = available.length > AVAILABLE_LIMIT ? ', …' : '';
      throw new OperationInputError(
        `“${path}” names unknown column “${field}”. Available columns: ${suggestions}${capped}.`,
      );
    }
    if (numericOrDate && column.type !== 'number' && column.type !== 'date')
      throw new OperationInputError(
        `“${path}” requires a number or date column; “${field}” has type ${column.type}.`,
      );
    if (numeric && column.type !== 'number')
      throw new OperationInputError(
        `“${path}” requires a number column; “${field}” has type ${column.type}.`,
      );
  }
}

function sortedRows(rows: DataRow[], input: ComputeInput): DataRow[] {
  if (!input.sort) return rows;
  return sortRows(rows, {
    kind: 'sort',
    id: 'assistant-compute',
    owner: 'data',
    by: input.sort.map(({ field, order }) => ({ column: field, direction: order })),
  });
}

/**
 * Computes bounded rows, validating each step against the columns it receives.
 * @throws {RowsWithheldError} When a calculation would reveal a withheld row.
 * @throws {OperationInputError} When a field is malformed, unavailable or has an incompatible type.
 */
export function computeRows(
  project: StudioProject,
  input: ComputeInput,
  options: { sendRows: boolean },
): ComputeResult {
  const problem = preparationProblem(project);
  if (problem) throw new OperationInputError(problem);
  const parsed = parseComputeInput(input);
  const table = parsed.table ?? 'rows';
  const points = mapOf(project.spec)?.points;
  if (table === 'points' && !points)
    throw new OperationInputError('This chart has no point rows. Use table “rows” instead.');
  const withheld = withheldColumns(project)[table];
  let rows = structuredClone(table === 'points' ? (points?.data ?? []) : project.spec.data);
  rows = rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([field]) => !withheld.has(field))),
  );
  const fieldMeta = table === 'rows' ? project.spec.fields : undefined;
  const fields = new Set(rows.flatMap(Object.keys));
  if (!rows.length) for (const field of Object.keys(fieldMeta ?? {})) fields.add(field);
  let available: Map<string, Column> = new Map(
    [...fields]
      .filter((field) => !withheld.has(field))
      .map((field) => [field, { type: fieldType(rows, field, fieldMeta), source: field }]),
  );
  const sourceCount = rows.length;
  let combined = options.sendRows;
  for (const [index, step] of parsed.transforms.entries()) {
    checkReferences(transformReads(step, `transforms[${index}]`), available, withheld);
    checkOutputs(step, `transforms[${index}]`, withheld);
    if (!combined) {
      checkPrivateStep(step, rows, sourceCount);
      combined = 'aggregate' in step;
    }
    rows = runTransforms(rows, [step]);
    available = columnsAfter(available, step, rows);
  }
  checkReferences(
    (parsed.columns ?? []).map((field, i) => ({ field, path: `columns[${i}]` })),
    available,
    withheld,
  );
  checkReferences(
    (parsed.sort ?? []).map(({ field }, i) => ({ field, path: `sort[${i}].field` })),
    available,
    withheld,
  );
  if (!combined)
    throw new RowsWithheldError(
      'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
      { canRetryWithAggregate: rows.length >= 2 },
    );
  rows = sortedRows(rows, parsed);
  const columns = (
    parsed.columns ?? [...available.keys()].filter((field) => !withheld.has(field))
  ).slice(0, COMPUTE_LIMITS.columns);
  const sources = Object.fromEntries(
    columns.flatMap((field) => {
      const column = available.get(field);
      return column?.computed && column.source !== undefined ? [[field, column.source]] : [];
    }),
  );
  const totalRows = rows.length;
  const limit = Math.min(parsed.limit ?? COMPUTE_LIMITS.rows, COMPUTE_LIMITS.rows);
  return {
    columns,
    rows: rows
      .slice(0, limit)
      .map((row) => Object.fromEntries(columns.map((field) => [field, row[field]]))),
    totalRows,
    truncated: totalRows > limit,
    ...(Object.keys(sources).length ? { sources } : {}),
  };
}
