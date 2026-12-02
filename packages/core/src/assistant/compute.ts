/** Executes read-only computations while tracking each step's columns, types and source lineage. */
import type {
  AggregateTransform,
  BinTransform,
  CalculateTransform,
  DataRow,
  FilterPredicate,
  FilterTransform,
  FoldTransform,
  JoinAggregateTransform,
  TimeUnitTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { type FieldType, fieldType } from '../document';
import { OperationInputError } from '../operations/types';
import type { StudioProject } from '../project';
import { sortRows } from '../recipe/sort';
import { mapOf } from '../spec-kind';
import { parseComputeInput } from './compute-parse';
import { withheldColumns } from './withheld';

/** Public computation parser, retained at the original entry point. */
export { parseComputeInput } from './compute-parse';
/** Public computation schema, retained at the original entry point. */
export { COMPUTE_TOOL } from './compute-schema';

/** OpenChart transform kinds accepted by `compute_rows`. */
export type ComputeTransform =
  | FilterTransform
  | CalculateTransform
  | AggregateTransform
  | JoinAggregateTransform
  | WindowTransform
  | TimeUnitTransform
  | BinTransform
  | FoldTransform;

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
interface Reference {
  field: string;
  path: string;
  numeric?: boolean;
}
interface Output {
  name: string;
  field?: string;
  type?: FieldType;
}
const ANALYTIC_KEY = Object.keys({ window: true })[0];
const AVAILABLE_LIMIT = 12;

function predicateReferences(predicate: FilterPredicate, path: string): Reference[] {
  if ('and' in predicate)
    return predicate.and.flatMap((child, i) => predicateReferences(child, `${path}.and[${i}]`));
  if ('or' in predicate)
    return predicate.or.flatMap((child, i) => predicateReferences(child, `${path}.or[${i}]`));
  if ('not' in predicate) return predicateReferences(predicate.not, `${path}.not`);
  return [{ field: predicate.field, path: `${path}.field` }];
}

function references(step: ComputeTransform, path: string): Reference[] {
  if ('filter' in step) return predicateReferences(step.filter, `${path}.filter`);
  if ('calculate' in step)
    return [
      { field: step.calculate.field, path: `${path}.calculate.field`, numeric: true },
      ...(step.calculate.field2 === undefined
        ? []
        : [{ field: step.calculate.field2, path: `${path}.calculate.field2`, numeric: true }]),
    ];
  if ('fold' in step) return step.fold.map((field, i) => ({ field, path: `${path}.fold[${i}]` }));
  if ('field' in step)
    return [{ field: step.field, path: `${path}.field`, numeric: 'bin' in step }];
  const kind =
    'aggregate' in step ? 'aggregate' : 'joinaggregate' in step ? 'joinaggregate' : ANALYTIC_KEY;
  const summaries =
    'aggregate' in step
      ? step.aggregate
      : 'joinaggregate' in step
        ? step.joinaggregate
        : step.window;
  return [
    ...summaries.map((item, i) => ({
      field: item.field,
      path: `${path}.${kind}[${i}].field`,
      numeric:
        'aggregate' in step || 'joinaggregate' in step
          ? !['count', 'distinct'].includes(item.op)
          : ['diff', 'pct_change', 'cumsum'].includes(item.op),
    })),
    ...(step.groupby ?? []).map((field, i) => ({ field, path: `${path}.groupby[${i}]` })),
    ...('sort' in step
      ? step.sort.map((key, i) => ({ field: key.field, path: `${path}.sort[${i}].field` }))
      : []),
  ];
}

function outputs(step: ComputeTransform): Output[] {
  if ('filter' in step) return [];
  if ('fold' in step) {
    const [key, value] = step.as ?? ['key', 'value'];
    return [
      { name: key, field: step.fold[0], type: 'text' },
      { name: value, field: step.fold[0] },
    ];
  }
  if ('calculate' in step) return [{ name: step.as, field: step.calculate.field, type: 'number' }];
  if (
    'timeUnit' in step &&
    ['yearmonth', 'yearmonthdate', 'monthdate', 'hoursminutes'].includes(step.timeUnit)
  )
    return [{ name: step.as, field: step.field }];
  if ('field' in step)
    return (typeof step.as === 'string' ? [step.as] : step.as).map((name) => ({
      name,
      field: step.field,
      type: 'number',
    }));
  const summaries =
    'aggregate' in step
      ? step.aggregate
      : 'joinaggregate' in step
        ? step.joinaggregate
        : step.window;
  return summaries.map((item) => ({
    name: item.as,
    field: ['count', 'distinct', 'rank'].includes(item.op) ? undefined : item.field,
    type: ['lag', 'lead', 'first_value'].includes(item.op) ? undefined : 'number',
  }));
}

function columnsAfter(
  columns: Map<string, Column>,
  step: ComputeTransform,
  rows: DataRow[],
): Map<string, Column> {
  const next = new Map(columns);
  if ('aggregate' in step) {
    next.clear();
    for (const field of step.groupby) {
      const column = columns.get(field);
      if (column) next.set(field, column);
    }
  }
  if ('fold' in step) for (const field of step.fold) next.delete(field);
  for (const output of outputs(step)) {
    const parent = output.field === undefined ? undefined : columns.get(output.field);
    const type =
      output.type ?? (rows.length ? fieldType(rows, output.name) : (parent?.type ?? 'text'));
    next.set(output.name, {
      type,
      computed: true,
      ...(parent?.source === undefined ? {} : { source: parent.source }),
    });
  }
  return next;
}

function smallestGroup(rows: DataRow[], groupby: readonly string[]): number {
  const sizes = new Map<string, number>();
  for (const row of rows) {
    const key = JSON.stringify(groupby.map((field) => row[field]));
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  let smallest = Number.POSITIVE_INFINITY;
  for (const size of sizes.values()) if (size < smallest) smallest = size;
  return smallest;
}

function checkOutputs(step: ComputeTransform, path: string, withheld: Set<string>): void {
  for (const { name } of outputs(step))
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
  for (const { field, path, numeric } of required) {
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
 * @throws {OperationInputError} When a field is malformed, unavailable or has an incompatible type.
 */
export function computeRows(
  project: StudioProject,
  input: ComputeInput,
  options: { sendRows: boolean },
): ComputeResult {
  const parsed = parseComputeInput(input);
  if (!options.sendRows && !parsed.transforms.some((step) => 'aggregate' in step))
    throw new OperationInputError(
      'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
    );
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
  let combined = options.sendRows;
  for (const [index, step] of parsed.transforms.entries()) {
    checkReferences(references(step, `transforms[${index}]`), available, withheld);
    checkOutputs(step, `transforms[${index}]`, withheld);
    if (!combined && 'fold' in step)
      throw new OperationInputError(
        'Rows are not sent for this chart, so fold must follow the first aggregate step.',
      );
    if (!combined && 'aggregate' in step) {
      // The first aggregate sees source rows; a group of one would return that row as is.
      if (smallestGroup(rows, step.groupby) < 2)
        throw new OperationInputError(
          'Rows are not sent for this chart, so each group must combine at least two rows. Group by fewer columns.',
        );
      combined = true;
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
