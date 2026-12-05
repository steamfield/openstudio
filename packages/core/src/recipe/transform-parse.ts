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
import type { Result } from '../errors';
import { predicate } from './predicate-parse';
import {
  at,
  choice,
  list,
  names,
  number,
  optional,
  pair,
  readBoolean,
  readObject,
  text,
} from './transform-readers';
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
  'mean',
  'sum',
  'min',
  'max',
  'count',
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
  'yearquarter',
  'yearweek',
  'yearmonth',
  'yearmonthdate',
  'monthdate',
  'hoursminutes',
] as const;
/** Relative offsets accepted by comparison predicates. */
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

/** The transform keys a derive step may hold. */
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

const ANALYTIC_KEY = Object.keys({ window: true })[0] as keyof { window: true };
function calculate(value: unknown, path: string): CalculateTransform['calculate'] {
  const input = at(value, path, readObject);
  const op = choice(input.op, `${path}.op`, ARITHMETIC);
  const field = text(input.field, `${path}.field`);
  const field2 = optional(input.field2, `${path}.field2`, text);
  const constant = optional(input.value, `${path}.value`, number);
  const operands = Number(field2 !== undefined) + Number(constant !== undefined);
  if (['+', '-', '*', '/'].includes(op) && operands === 0)
    throw new SyntaxError(
      `“${path}” uses ${op} and needs one of field2 or value; it has neither. Add field2 for another column or value for a number.`,
    );
  if (['+', '-', '*', '/'].includes(op) && operands === 2)
    throw new SyntaxError(
      `“${path}” uses ${op} and needs one of field2 or value; it has both. Keep only field2 for another column, or only value for a number.`,
    );
  if (!['+', '-', '*', '/'].includes(op) && operands !== 0)
    throw new SyntaxError(`“${path}” uses ${op}, which reads only field. Remove field2 and value.`);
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
  if (step !== undefined && step <= 0) throw new SyntaxError(`“${path}.step” must be positive.`);
  if (maxbins !== undefined && (!Number.isInteger(maxbins) || maxbins < 1))
    throw new SyntaxError(`“${path}.maxbins” must be a positive integer.`);
  const nice = input.nice === undefined ? undefined : at(input.nice, `${path}.nice`, readBoolean);
  const scaleType =
    input.scaleType === undefined
      ? undefined
      : choice(input.scaleType, `${path}.scaleType`, ['linear', 'log']);
  const bin: Exclude<BinTransform['bin'], true> = {
    ...(step === undefined ? {} : { step }),
    ...(maxbins === undefined ? {} : { maxbins }),
    ...(nice === undefined ? {} : { nice }),
    ...(scaleType === undefined ? {} : { scaleType }),
  };
  if (input.extent !== undefined) {
    const extent = list(input.extent, `${path}.extent`);
    if (extent.length !== 2) throw new SyntaxError(`“${path}.extent” must contain two numbers.`);
    bin.extent = [number(extent[0], `${path}.extent[0]`), number(extent[1], `${path}.extent[1]`)];
    if (bin.extent[0] >= bin.extent[1]) throw new SyntaxError(`“${path}.extent” must increase.`);
  }
  return bin;
}

function frameBound(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value));
}

function frame(value: unknown, path: string): NonNullable<WindowTransform['frame']> {
  const bounds = list(value, path);
  const [start, end] = bounds;
  if (bounds.length !== 2 || !frameBound(start) || !frameBound(end))
    throw new SyntaxError(`“${path}” must contain two integers or nulls.`);
  if (start !== null && end !== null && start > end)
    throw new SyntaxError(`“${path}” must start at or before its end.`);
  return [start, end];
}

function downsample(value: unknown, path: string): DownsampleTransform {
  const input = at(value, path, readObject);
  const points = number(input.points, `${path}.points`);
  if (!Number.isInteger(points) || points < 3)
    throw new SyntaxError(`“${path}.points” must be an integer of at least 3.`);
  const x = text(input.x, `${path}.x`);
  if (typeof input.y !== 'string' && !Array.isArray(input.y))
    throw new SyntaxError(
      `“${path}.y” must be a nonempty string or a nonempty list of nonempty strings.`,
    );
  const y = typeof input.y === 'string' ? input.y : names(input.y, `${path}.y`);
  if (!x.trim()) throw new SyntaxError(`“${path}.x” must be a nonempty string.`);
  if (
    (typeof y === 'string' ? [y] : y).length === 0 ||
    (typeof y === 'string' ? [y] : y).some((name) => !name.trim())
  )
    throw new SyntaxError(
      `“${path}.y” must be a nonempty string or a nonempty list of nonempty strings.`,
    );
  const groupby = optional(input.groupby, `${path}.groupby`, names);
  return { downsample: { points, x, y, ...(groupby === undefined ? {} : { groupby }) } };
}

function analytic(input: Record<string, unknown>, path: string): WindowTransform {
  const operations = list(input.window, `${path}.${ANALYTIC_KEY}`).map((item, index) => {
    const itemPath = `${path}.${ANALYTIC_KEY}[${index}]`;
    const value = at(item, itemPath, readObject);
    const offset = optional(value.offset, `${itemPath}.offset`, number);
    if (offset !== undefined && (!Number.isInteger(offset) || offset < 0))
      throw new SyntaxError(`“${itemPath}.offset” must be a nonnegative integer.`);
    return {
      op: choice(value.op, `${itemPath}.op`, ANALYTICS),
      field: text(value.field, `${itemPath}.field`),
      as: text(value.as, `${itemPath}.as`),
      ...(offset === undefined ? {} : { offset }),
    };
  });
  const groupby = optional(input.groupby, `${path}.groupby`, names);
  const bounds = optional(input.frame, `${path}.frame`, frame);
  if (
    bounds !== undefined &&
    !operations.some(({ op }) => ['mean', 'sum', 'min', 'max', 'count'].includes(op))
  )
    throw new SyntaxError(`“${path}.frame” applies only to mean, sum, min, max and count.`);
  return {
    window: operations,
    sort: sort(input.sort, `${path}.sort`),
    ...(groupby === undefined ? {} : { groupby }),
    ...(bounds === undefined ? {} : { frame: bounds }),
  };
}

/**
 * Parses `value` as exactly one transform whose key is in `keys`.
 * @param path - Where `value` sits in the caller's input ("transforms[0]", "transform"); every
 *   error names the full path under it.
 * @throws SyntaxError Naming the full path of the first invalid field, or saying the
 *   value must contain exactly one of `keys`.
 */
function parsedTransform(
  value: unknown,
  path: string,
  keys: readonly TransformKey[],
): ParsedTransform {
  const input = at(value, path, readObject);
  const matched = TRANSFORM_KEYS.filter((key) => Object.hasOwn(input, key));
  if (matched.length !== 1)
    throw new SyntaxError(`“${path}” must contain exactly one supported transform key.`);
  if (!keys.includes(matched[0]))
    throw new SyntaxError(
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
  if (matched[0] === 'joinaggregate') {
    const groupby = optional(input.groupby, `${path}.groupby`, names);
    return {
      joinaggregate: summaries(input.joinaggregate, `${path}.joinaggregate`),
      ...(groupby === undefined ? {} : { groupby }),
    };
  }
  if (matched[0] === 'fold')
    return { fold: names(input.fold, `${path}.fold`), as: optional(input.as, `${path}.as`, pair) };
  if (matched[0] === 'timeUnit') {
    const timeUnit = choice(input.timeUnit, `${path}.timeUnit`, TIME_UNITS);
    const utc = input.utc === undefined ? undefined : at(input.utc, `${path}.utc`, readBoolean);
    const output = optional(input.output, `${path}.output`, (value, field) =>
      choice(value, field, ['value', 'start']),
    );
    if (
      output === 'start' &&
      !['year', 'yearquarter', 'yearmonth', 'yearweek', 'yearmonthdate'].includes(timeUnit)
    )
      throw new SyntaxError(`“${path}.output” needs a truncating time unit when set to start.`);
    return {
      timeUnit,
      field: text(input.field, `${path}.field`),
      as: text(input.as, `${path}.as`),
      ...(utc === undefined ? {} : { utc }),
      ...(output === undefined ? {} : { output }),
    };
  }
  if (matched[0] === 'bin')
    return {
      bin: binParameters(input.bin, `${path}.bin`),
      field: text(input.field, `${path}.field`),
      as: typeof input.as === 'string' ? input.as : pair(input.as, `${path}.as`),
    };
  if (matched[0] === 'downsample') return downsample(input.downsample, `${path}.downsample`);
  if (matched[0] === ANALYTIC_KEY) return analytic(input, path);
  const exhausted: never = matched[0];
  return exhausted;
}

/**
 * Returns a checked transform or its parse failure without throwing expected input errors.
 * @param path - The input field path each failure names, such as "transforms[0]" or "transform".
 * @throws Error when parsing encounters an unexpected failure.
 */
export function parseTransform(
  value: unknown,
  path: string,
  keys: readonly TransformKey[],
): Result<ParsedTransform> {
  try {
    return { ok: true, value: parsedTransform(value, path, keys) };
  } catch (cause) {
    if (cause instanceof SyntaxError) return { ok: false, message: cause.message, cause };
    throw cause;
  }
}
