/**
 * Parses one model-written OpenChart transform into a checked transform, naming the full field
 * path of anything wrong. `compute_rows` accepts every key here; a derive step accepts only the
 * row-preserving ones.
 */

import type {
  AggregateTransform,
  BinTransform,
  CalculateTransform,
  DownsampleTransform,
  FilterTransform,
  FoldTransform,
  JoinAggregateTransform,
  TimeUnitTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';

import { readBoolean, readObject } from '../operations/define';
import { OperationInputError } from '../operations/types';
import { predicate } from './predicate-parse';
import { at, choice, list, names, number, optional, pair, text } from './transform-readers';
/** Accepted computation arithmetic. */
export const ARITHMETIC = [
  '+',
  '-',
  '*',
  '/',
  'abs',
  'round',
  'floor',
  'ceil',
  'log',
  'sqrt',
] as const;
/** Accepted computation aggregates. */
export const AGGREGATES = [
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
/** Accepted computation analytics. */
export const ANALYTICS = [
  'lag',
  'lead',
  'diff',
  'pct_change',
  'cumsum',
  'rank',
  'first_value',
] as const;
/** Accepted computation time units. */
export const TIME_UNITS = [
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
export { RELATIVE_TIME_UNITS } from './predicate-parse';

// Keys of an object, not a string list: core's boundary check reads that quoted key as the browser global.
const TRANSFORMS = {
  filter: true,
  calculate: true,
  aggregate: true,
  joinaggregate: true,
  window: true,
  timeUnit: true,
  bin: true,
  fold: true,
  downsample: true,
} as const;

/** A transform key the parser reads. */
export type TransformKey = keyof typeof TRANSFORMS;

/** Every transform key the parser reads, in the order the tool schema lists them. */
export const TRANSFORM_KEYS = Object.keys(TRANSFORMS) as TransformKey[];

/** The keys whose transform keeps every row and adds columns: what a derive step may hold. */
export const ROW_PRESERVING_KEYS: readonly TransformKey[] = Object.keys({
  calculate: true,
  window: true,
  joinaggregate: true,
  bin: true,
  downsample: true,
} satisfies Partial<Record<TransformKey, true>>) as TransformKey[];

/** A transform the parser returns. */
export type ParsedTransform =
  | FilterTransform
  | CalculateTransform
  | AggregateTransform
  | JoinAggregateTransform
  | WindowTransform
  | TimeUnitTransform
  | BinTransform
  | FoldTransform
  | DownsampleTransform;

const ANALYTIC_KEY = Object.keys({ window: true })[0];
function calculate(value: unknown, path: string): CalculateTransform['calculate'] {
  const input = at(value, path, readObject);
  const op = choice(input.op, `${path}.op`, ARITHMETIC);
  const field = text(input.field, `${path}.field`);
  const field2 = optional(input.field2, `${path}.field2`, text);
  const constant = optional(input.value, `${path}.value`, number);
  const operands = Number(field2 !== undefined) + Number(constant !== undefined);
  if (['+', '-', '*', '/'].includes(op) && operands === 0)
    throw new OperationInputError(
      `“${path}” uses ${op} and needs one of field2 or value; it has neither. Add field2 for another column or value for a number.`,
    );
  if (['+', '-', '*', '/'].includes(op) && operands === 2)
    throw new OperationInputError(
      `“${path}” uses ${op} and needs one of field2 or value; it has both. Keep only field2 for another column, or only value for a number.`,
    );
  if (!['+', '-', '*', '/'].includes(op) && operands !== 0)
    throw new OperationInputError(
      `“${path}” uses ${op}, which reads only field. Remove field2 and value.`,
    );
  return {
    op,
    field,
    ...(field2 === undefined ? {} : { field2 }),
    ...(constant === undefined ? {} : { value: constant }),
  };
}

function sort(value: unknown, path: string): WindowTransform['sort'] {
  return list(value, path).map((item, index) => {
    const input = at(item, `${path}[${index}]`, readObject);
    const order =
      input.order === undefined
        ? undefined
        : choice(input.order, `${path}[${index}].order`, ['ascending', 'descending']);
    return {
      field: text(input.field, `${path}[${index}].field`),
      ...(order === undefined ? {} : { order }),
    };
  });
}

function summaries(value: unknown, path: string): AggregateTransform['aggregate'] {
  return list(value, path).map((item, index) => {
    const input = at(item, `${path}[${index}]`, readObject);
    return {
      op: choice(input.op, `${path}[${index}].op`, AGGREGATES),
      field: text(input.field, `${path}[${index}].field`),
      as: text(input.as, `${path}[${index}].as`),
    };
  });
}

function binParameters(value: unknown, path: string): BinTransform['bin'] {
  if (value === true) return true;
  const input = at(value, path, readObject);
  const step = optional(input.step, `${path}.step`, number);
  const maxbins = optional(input.maxbins, `${path}.maxbins`, number);
  if (step !== undefined && step <= 0)
    throw new OperationInputError(`“${path}.step” must be positive.`);
  if (maxbins !== undefined && (!Number.isInteger(maxbins) || maxbins < 1))
    throw new OperationInputError(`“${path}.maxbins” must be a positive integer.`);
  const bin: Exclude<BinTransform['bin'], true> = {
    step,
    maxbins,
    nice: input.nice === undefined ? undefined : at(input.nice, `${path}.nice`, readBoolean),
    scaleType:
      input.scaleType === undefined
        ? undefined
        : choice(input.scaleType, `${path}.scaleType`, ['linear', 'log']),
  };
  if (input.extent !== undefined) {
    const extent = list(input.extent, `${path}.extent`);
    if (extent.length !== 2)
      throw new OperationInputError(`“${path}.extent” must contain two numbers.`);
    bin.extent = [number(extent[0], `${path}.extent[0]`), number(extent[1], `${path}.extent[1]`)];
    if (bin.extent[0] >= bin.extent[1])
      throw new OperationInputError(`“${path}.extent” must increase.`);
  }
  return bin;
}

function analytic(input: Record<string, unknown>, path: string): WindowTransform {
  return {
    window: list(input.window, `${path}.${ANALYTIC_KEY}`).map((item, index) => {
      const itemPath = `${path}.${ANALYTIC_KEY}[${index}]`;
      const value = at(item, itemPath, readObject);
      const offset = optional(value.offset, `${itemPath}.offset`, number);
      if (offset !== undefined && (!Number.isInteger(offset) || offset < 0))
        throw new OperationInputError(`“${itemPath}.offset” must be a nonnegative integer.`);
      return {
        op: choice(value.op, `${itemPath}.op`, ANALYTICS),
        field: text(value.field, `${itemPath}.field`),
        as: text(value.as, `${itemPath}.as`),
        ...(offset === undefined ? {} : { offset }),
      };
    }),
    sort: sort(input.sort, `${path}.sort`),
    groupby: optional(input.groupby, `${path}.groupby`, names),
  };
}

/**
 * Parses `value` as exactly one transform whose key is in `keys`.
 * @param path - Where `value` sits in the caller's input ("transforms[0]", "transform"); every
 *   error names the full path under it.
 * @throws {OperationInputError} Naming the full path of the first invalid field, or saying the
 *   value must contain exactly one of `keys`.
 */
export function parseTransform(
  value: unknown,
  path: string,
  keys: readonly TransformKey[],
): ParsedTransform {
  const input = at(value, path, readObject);
  const matched = TRANSFORM_KEYS.filter((key) => Object.hasOwn(input, key));
  if (matched.length !== 1)
    throw new OperationInputError(`“${path}” must contain exactly one supported transform key.`);
  if (!keys.includes(matched[0]))
    throw new OperationInputError(
      `“${path}” has unsupported transform key “${matched[0]}”. Allowed keys: ${keys.join(', ')}.`,
    );
  if (matched[0] === 'filter') return { filter: predicate(input.filter, `${path}.filter`) };
  if (matched[0] === 'calculate')
    return {
      calculate: calculate(input.calculate, `${path}.calculate`),
      as: text(input.as, `${path}.as`),
    };
  if (matched[0] === 'aggregate')
    return {
      aggregate: summaries(input.aggregate, `${path}.aggregate`),
      groupby: names(input.groupby, `${path}.groupby`),
    };
  if (matched[0] === 'joinaggregate')
    return {
      joinaggregate: summaries(input.joinaggregate, `${path}.joinaggregate`),
      groupby: optional(input.groupby, `${path}.groupby`, names),
    };
  if (matched[0] === 'fold')
    return { fold: names(input.fold, `${path}.fold`), as: optional(input.as, `${path}.as`, pair) };
  if (matched[0] === 'timeUnit')
    return {
      timeUnit: choice(input.timeUnit, `${path}.timeUnit`, TIME_UNITS),
      field: text(input.field, `${path}.field`),
      as: text(input.as, `${path}.as`),
    };
  if (matched[0] === 'bin')
    return {
      bin: binParameters(input.bin, `${path}.bin`),
      field: text(input.field, `${path}.field`),
      as: typeof input.as === 'string' ? input.as : pair(input.as, `${path}.as`),
    };
  // Phase 2 lane d parses downsample.
  if (matched[0] === 'downsample') throw new Error('Parsing downsample is not implemented yet.');
  return analytic(input, path);
}
