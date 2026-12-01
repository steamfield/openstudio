/** Validates and runs read-only computations over prepared chart rows. */
import type {
  AggregateTransform,
  BinTransform,
  CalculateTransform,
  DataRow,
  FieldPredicate,
  FilterPredicate,
  FilterTransform,
  FoldTransform,
  JoinAggregateTransform,
  RelativeTimeRef,
  TimeUnitTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import {
  type FieldPath,
  readBoolean,
  readColumnNames,
  readNumber,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from '../operations/define';
import { OperationInputError } from '../operations/types';
import type { StudioProject } from '../project';
import { sortRows } from '../recipe/sort';
import type { JsonSchema } from './json-schema';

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
}

/** Maximum rows and columns returned by `computeRows`. */
export const COMPUTE_LIMITS: { readonly rows: 50; readonly columns: 20 } = {
  rows: 50,
  columns: 20,
};

const ARITHMETIC = ['+', '-', '*', '/', 'abs', 'round', 'floor', 'ceil', 'log', 'sqrt'] as const;
const AGGREGATES = [
  'count',
  'sum',
  'mean',
  'median',
  'min',
  'max',
  'variance',
  'stdev',
  'distinct',
  'q1',
  'q3',
] as const;
const ANALYTICS = ['lag', 'lead', 'diff', 'pct_change', 'cumsum', 'rank', 'first_value'] as const;
const TIME_UNITS = [
  'year',
  'quarter',
  'month',
  'week',
  'day',
  'dayofyear',
  'date',
  'hours',
  'minutes',
  'seconds',
  'milliseconds',
  'yearmonth',
  'yearmonthdate',
  'monthdate',
  'hoursminutes',
] as const;
const TEXT: JsonSchema = { type: 'string' };
const NAMES: JsonSchema = { type: 'array', items: TEXT };
const PAIR: JsonSchema = { ...NAMES, minItems: 2, maxItems: 2 };
const SORT: JsonSchema = {
  type: 'object',
  properties: { field: TEXT, order: { enum: ['ascending', 'descending'] } },
  required: ['field'],
};
const SUMMARY: JsonSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: { op: { enum: AGGREGATES }, field: TEXT, as: TEXT },
    required: ['op', 'field', 'as'],
  },
};
const TRANSFORM_SHAPES: Record<string, JsonSchema> = {
  filter: { type: 'object', properties: { filter: { type: 'object' } }, required: ['filter'] },
  calculate: {
    type: 'object',
    properties: {
      calculate: {
        type: 'object',
        properties: {
          op: { enum: ARITHMETIC },
          field: TEXT,
          field2: TEXT,
          value: { type: 'number' },
        },
        required: ['op', 'field'],
      },
      as: TEXT,
    },
    required: ['calculate', 'as'],
  },
  aggregate: {
    type: 'object',
    properties: { aggregate: SUMMARY, groupby: NAMES },
    required: ['aggregate', 'groupby'],
  },
  joinaggregate: {
    type: 'object',
    properties: { joinaggregate: SUMMARY, groupby: NAMES },
    required: ['joinaggregate'],
  },
  window: {
    type: 'object',
    properties: {
      window: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            op: { enum: ANALYTICS },
            field: TEXT,
            as: TEXT,
            offset: { type: 'integer', minimum: 0 },
          },
          required: ['op', 'field', 'as'],
        },
      },
      sort: { type: 'array', items: SORT },
      groupby: NAMES,
    },
    required: [...Object.keys({ window: true }), 'sort'],
  },
  timeUnit: {
    type: 'object',
    properties: { timeUnit: { enum: TIME_UNITS }, field: TEXT, as: TEXT },
    required: ['timeUnit', 'field', 'as'],
  },
  bin: {
    type: 'object',
    properties: {
      bin: {
        anyOf: [
          { const: true },
          {
            type: 'object',
            properties: {
              step: { type: 'number', exclusiveMinimum: 0 },
              maxbins: { type: 'integer', minimum: 1 },
              nice: { type: 'boolean' },
              extent: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
              scaleType: { enum: ['linear', 'log'] },
            },
          },
        ],
      },
      field: TEXT,
      as: { anyOf: [TEXT, PAIR] },
    },
    required: ['bin', 'field', 'as'],
  },
  fold: { type: 'object', properties: { fold: NAMES, as: PAIR }, required: ['fold'] },
};

/** Tool descriptor for read-only transforms, sorting and projection. */
export const COMPUTE_TOOL: { name: 'compute_rows'; description: string; input: JsonSchema } = {
  name: 'compute_rows',
  description:
    'Compute summaries or derived values from the prepared chart rows without editing the project. Transforms run in order; sorting and projection follow. Returns at most 50 rows and 20 columns, with the full row total.',
  input: {
    type: 'object',
    properties: {
      transforms: { type: 'array', items: { oneOf: Object.values(TRANSFORM_SHAPES) } },
      sort: { type: 'array', items: { ...SORT, required: ['field', 'order'] } },
      columns: {
        ...NAMES,
        description:
          'Distinct column names in output order; omitted means all columns, capped at 20.',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        description: 'Maximum rows to return, capped at 50; omitted means 50.',
      },
    },
    required: ['transforms'],
  },
};

function readList(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new OperationInputError(`“${field}” must be an array.`);
  return value;
}

function readPair(input: unknown, field: FieldPath): [string, string] {
  const names = readColumnNames(input, field);
  if (names.length !== 2)
    throw new OperationInputError(`“${field}” must contain two column names.`);
  return [names[0], names[1]];
}

function readComparison(value: unknown): number | RelativeTimeRef {
  if (typeof value === 'number') return readNumber({ value }, 'value');
  return {
    anchor: readOneOf(value, 'anchor', ['min', 'max']),
    offset: readNumber(value, 'offset'),
    unit: readOneOf(value, 'unit', ['day', 'week', 'month', 'quarter', 'year']),
  };
}

function readPredicate(value: unknown): FilterPredicate {
  const predicate = readObject(value, []);
  if ('and' in predicate) return { and: readList(predicate.and, 'filter.and').map(readPredicate) };
  if ('or' in predicate) return { or: readList(predicate.or, 'filter.or').map(readPredicate) };
  if ('not' in predicate) return { not: readPredicate(predicate.not) };
  const parsed: FieldPredicate = { field: readString(predicate, 'field') };
  if ('equal' in predicate) parsed.equal = predicate.equal;
  for (const key of ['lt', 'lte', 'gt', 'gte'] as const) {
    if (key in predicate) parsed[key] = readComparison(predicate[key]);
  }
  if ('range' in predicate) {
    const range = readList(predicate.range, 'filter.range');
    if (range.length !== 2)
      throw new OperationInputError('“filter.range” must contain two bounds.');
    parsed.range = [readComparison(range[0]), readComparison(range[1])];
  }
  if ('oneOf' in predicate) parsed.oneOf = readList(predicate.oneOf, 'filter.oneOf');
  if ('valid' in predicate) parsed.valid = readBoolean(predicate, 'valid');
  if (Object.keys(parsed).length === 1)
    throw new OperationInputError('“filter” must name a comparison.');
  return parsed;
}

function readSort(value: unknown): WindowTransform['sort'] {
  return readList(value, 'sort').map((key) => ({
    field: readString(key, 'field'),
    order: readOptional(key, 'order', (item, path) =>
      readOneOf(item, path, ['ascending', 'descending']),
    ),
  }));
}

function readComputeSort(value: unknown): NonNullable<ComputeInput['sort']> {
  return readList(value, 'sort').map((key) => ({
    field: readString(key, 'field'),
    order: readOneOf(key, 'order', ['ascending', 'descending']),
  }));
}

function readSummaries(value: unknown, field: string): AggregateTransform['aggregate'] {
  return readList(value, field).map((summary) => ({
    op: readOneOf(summary, 'op', AGGREGATES),
    field: readString(summary, 'field'),
    as: readString(summary, 'as'),
  }));
}

function readBin(step: Record<string, unknown>): BinTransform {
  const bin: BinTransform['bin'] =
    step.bin === true
      ? true
      : {
          step: readOptional(step.bin, 'step', readNumber),
          maxbins: readOptional(step.bin, 'maxbins', readNumber),
          nice: readOptional(step.bin, 'nice', readBoolean),
          scaleType: readOptional(step.bin, 'scaleType', (value, path) =>
            readOneOf(value, path, ['linear', 'log']),
          ),
        };
  if (bin !== true) {
    readObject(step.bin, []);
    if (bin.step !== undefined && bin.step <= 0)
      throw new OperationInputError('“bin.step” must be positive.');
    if (bin.maxbins !== undefined && (!Number.isInteger(bin.maxbins) || bin.maxbins < 1))
      throw new OperationInputError('“bin.maxbins” must be a positive integer.');
    const options = readObject(step.bin, []);
    if (options.extent !== undefined) {
      const extent = readList(options.extent, 'bin.extent');
      if (extent.length !== 2)
        throw new OperationInputError('“bin.extent” must contain two numbers.');
      bin.extent = [
        readNumber({ value: extent[0] }, 'value'),
        readNumber({ value: extent[1] }, 'value'),
      ];
      if (bin.extent[0] >= bin.extent[1])
        throw new OperationInputError('“bin.extent” must increase.');
    }
  }
  return {
    bin,
    field: readString(step, 'field'),
    as: typeof step.as === 'string' ? step.as : readPair(step, 'as'),
  };
}

function readAnalyticTransform(step: Record<string, unknown>): WindowTransform {
  return {
    window: readList(step.window, 'transforms').map((item) => {
      const offset = readOptional(item, 'offset', readNumber);
      if (offset !== undefined && (!Number.isInteger(offset) || offset < 0))
        throw new OperationInputError('“offset” must be a nonnegative integer.');
      return {
        op: readOneOf(item, 'op', ANALYTICS),
        field: readString(item, 'field'),
        as: readString(item, 'as'),
        offset,
      };
    }),
    sort: readSort(step.sort),
    groupby: readOptional(step, 'groupby', readColumnNames),
  };
}

function readTransform(value: unknown): ComputeTransform {
  const step = readObject({ transform: value }, 'transform');
  if (Object.keys(TRANSFORM_SHAPES).filter((key) => Object.hasOwn(step, key)).length !== 1)
    throw new OperationInputError(
      'Each “transform” must contain exactly one supported transform key.',
    );
  if ('filter' in step) return { filter: readPredicate(step.filter) };
  if ('calculate' in step)
    return {
      calculate: {
        op: readOneOf(step.calculate, 'op', ARITHMETIC),
        field: readString(step.calculate, 'field'),
        field2: readOptional(step.calculate, 'field2', readString),
        value: readOptional(step.calculate, 'value', readNumber),
      },
      as: readString(step, 'as'),
    };
  if ('aggregate' in step)
    return {
      aggregate: readSummaries(step.aggregate, 'aggregate'),
      groupby: readColumnNames(step, 'groupby'),
    };
  if ('joinaggregate' in step)
    return {
      joinaggregate: readSummaries(step.joinaggregate, 'joinaggregate'),
      groupby: readOptional(step, 'groupby', readColumnNames),
    };
  if ('fold' in step)
    return { fold: readColumnNames(step, 'fold'), as: readOptional(step, 'as', readPair) };
  if ('timeUnit' in step)
    return {
      timeUnit: readOneOf(step, 'timeUnit', TIME_UNITS),
      field: readString(step, 'field'),
      as: readString(step, 'as'),
    };
  if ('bin' in step) return readBin(step);
  return readAnalyticTransform(step);
}

/** Validates model computation input. @throws {OperationInputError} Naming a malformed field. */
export function parseComputeInput(input: unknown): ComputeInput {
  const raw = readObject(input, []);
  const transforms = readList(raw.transforms, 'transforms').map(readTransform);
  const sort = raw.sort === undefined ? undefined : readComputeSort(raw.sort);
  const columns = readOptional(raw, 'columns', readColumnNames);
  if (columns && new Set(columns).size !== columns.length)
    throw new OperationInputError('“columns” must not contain duplicates.');
  const limit = readOptional(raw, 'limit', readNumber);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1))
    throw new OperationInputError('“limit” must be a positive integer.');
  return {
    transforms,
    ...(sort === undefined ? {} : { sort }),
    ...(columns === undefined ? {} : { columns }),
    ...(limit === undefined ? {} : { limit }),
  };
}

function predicateFields(predicate: FilterPredicate): string[] {
  if ('and' in predicate) return predicate.and.flatMap(predicateFields);
  if ('or' in predicate) return predicate.or.flatMap(predicateFields);
  if ('not' in predicate) return predicateFields(predicate.not);
  return [predicate.field];
}

function transformFields(step: ComputeTransform): string[] {
  if ('filter' in step) return predicateFields(step.filter);
  if ('calculate' in step)
    return [
      step.calculate.field,
      ...(step.calculate.field2 === undefined ? [] : [step.calculate.field2]),
    ];
  if ('fold' in step) return step.fold;
  if ('field' in step) return [step.field];
  const summaries =
    'aggregate' in step
      ? step.aggregate
      : 'joinaggregate' in step
        ? step.joinaggregate
        : step.window;
  return [
    ...summaries.map((item) => item.field),
    ...(step.groupby ?? []),
    ...('sort' in step ? step.sort.map((key) => key.field) : []),
  ];
}

function transformOutputs(step: ComputeTransform): string[] {
  if ('filter' in step) return [];
  if ('fold' in step) return step.as ?? ['key', 'value'];
  if ('as' in step) return typeof step.as === 'string' ? [step.as] : step.as;
  const summaries =
    'aggregate' in step
      ? step.aggregate
      : 'joinaggregate' in step
        ? step.joinaggregate
        : step.window;
  return summaries.map((item) => item.as);
}

function checkColumns(fields: readonly string[], available: Set<string>): void {
  for (const field of fields) {
    if (!available.has(field))
      throw new OperationInputError(`Unknown column “${field}”. Use an available column name.`);
  }
}

/**
 * Computes bounded rows without editing the project.
 * @throws {OperationInputError} When input is malformed or names an unavailable column.
 */
export function computeRows(project: StudioProject, input: ComputeInput): ComputeResult {
  const parsed = parseComputeInput(input);
  const available = new Set(project.spec.data.flatMap(Object.keys));
  if (!project.spec.data.length) {
    for (const field of Object.keys(project.spec.fields ?? {})) available.add(field);
  }
  for (const step of parsed.transforms) {
    checkColumns(transformFields(step), available);
    for (const field of transformOutputs(step)) available.add(field);
  }
  checkColumns(parsed.columns ?? [], available);
  checkColumns(parsed.sort?.map((key) => key.field) ?? [], available);
  let rows = runTransforms(structuredClone(project.spec.data), parsed.transforms);
  if (parsed.sort)
    rows = sortRows(rows, {
      kind: 'sort',
      id: 'assistant-compute',
      owner: 'data',
      by: parsed.sort.map(({ field, order }) => ({ column: field, direction: order })),
    });
  const columns = (parsed.columns ?? [...new Set(rows.flatMap(Object.keys))]).slice(
    0,
    COMPUTE_LIMITS.columns,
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
  };
}
