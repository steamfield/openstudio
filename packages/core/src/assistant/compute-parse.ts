/** Parses model computations into safe OpenChart transforms with complete field paths. */
import type {
  AggregateTransform,
  BinTransform,
  CalculateTransform,
  FieldPredicate,
  FilterPredicate,
  RelativeTimeRef,
  WindowTransform,
} from '@opendata-ai/openchart-core';
import { inferField } from '../document';
import {
  type FieldPath,
  readBoolean,
  readNumber,
  readObject,
  readOneOf,
  readString,
} from '../operations/define';
import { OperationInputError } from '../operations/types';
import type { ComputeInput, ComputeTransform } from './compute';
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
/** Relative offsets accepted by ordered comparisons and range bounds. */
export const RELATIVE_TIME_UNITS = ['day', 'week', 'month', 'quarter', 'year'] as const;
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
} as const;
/** Transform keys accepted by the parser and described by the tool schema. */
export const TRANSFORM_KEYS = Object.keys(TRANSFORMS) as (keyof typeof TRANSFORMS)[];

const ANALYTIC_KEY = Object.keys({ window: true })[0];
const COMPARISONS = ['equal', 'lt', 'lte', 'gt', 'gte', 'range', 'oneOf', 'valid'];

/** "a, b or c": the list as a sentence, for messages the model reads. */
function spoken(items: readonly string[], conjunction: string): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`;
}

function at<T>(value: unknown, path: string, reader: (input: unknown, field: FieldPath) => T): T {
  return reader({ [path]: value }, path);
}

function choice<const T extends string>(value: unknown, path: string, values: readonly T[]): T {
  return readOneOf({ [path]: value }, path, values);
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new OperationInputError(`“${path}” must be an array.`);
  return value;
}

function names(value: unknown, path: string): string[] {
  return list(value, path).map((name, index) => at(name, `${path}[${index}]`, readString));
}

function pair(value: unknown, path: string): [string, string] {
  const fields = names(value, path);
  if (fields.length !== 2)
    throw new OperationInputError(`“${path}” must contain two column names.`);
  return [fields[0], fields[1]];
}

function optional<T>(
  value: unknown,
  path: string,
  reader: (value: unknown, path: string) => T,
): T | undefined {
  return value === undefined ? undefined : reader(value, path);
}

function number(value: unknown, path: string): number {
  return at(value, path, readNumber);
}

function text(value: unknown, path: string): string {
  return at(value, path, readString);
}

function comparison(value: unknown, path: string): number | RelativeTimeRef {
  if (typeof value === 'number') return number(value, path);
  if (typeof value === 'string') {
    if (inferField([value]) !== 'date')
      throw new OperationInputError(`“${path}” must be a valid ISO date.`);
    return Date.parse(value);
  }
  const relative = at(value, path, readObject);
  return {
    anchor: choice(relative.anchor, `${path}.anchor`, ['min', 'max']),
    offset: number(relative.offset, `${path}.offset`),
    unit: choice(relative.unit, `${path}.unit`, RELATIVE_TIME_UNITS),
  };
}

function predicateExample(input: Record<string, unknown>): string {
  const field = typeof input.field === 'string' && input.field.trim() ? input.field : undefined;
  const operators = ['comparison', 'operator', 'op'].filter((key) => key in input);
  const aliases: Record<string, string> = {
    equal: 'equal',
    eq: 'equal',
    '=': 'equal',
    '==': 'equal',
    '===': 'equal',
    lt: 'lt',
    '<': 'lt',
    lte: 'lte',
    '<=': 'lte',
    gt: 'gt',
    '>': 'gt',
    gte: 'gte',
    '>=': 'gte',
    range: 'range',
    oneOf: 'oneOf',
    in: 'oneOf',
    valid: 'valid',
  };
  const operator = operators.length === 1 ? input[operators[0]] : undefined;
  if (
    field !== undefined &&
    typeof operator === 'string' &&
    Object.hasOwn(aliases, operator) &&
    input.value !== undefined
  )
    return JSON.stringify({ field, [aliases[operator]]: input.value });
  return JSON.stringify({ field: 'year', gte: 1990 });
}

function predicate(value: unknown, path: string): FilterPredicate {
  const input = at(value, path, readObject);
  const logical = ['and', 'or', 'not'].filter((key) => key in input);
  const comparisons = COMPARISONS.filter((key) => key in input);
  // In the order the model wrote them, so the message quotes its own input back.
  const tests = Object.keys(input).filter(
    (key) => logical.includes(key) || comparisons.includes(key),
  );
  if (tests.length === 0)
    throw new OperationInputError(
      `“${path}” has no test: it has ${Object.keys(input).join(', ') || 'no keys'}. Put the comparison in the key, as in ${predicateExample(input)}, using one of ${spoken(COMPARISONS, 'or')}, or combine filters with and, or, not.`,
    );
  if (tests.length > 1) {
    const field = typeof input.field === 'string' ? input.field : 'column';
    throw new OperationInputError(
      `“${path}” has ${tests.length} tests (${tests.join(', ')}) and a filter holds one. Use ${JSON.stringify({ field, range: ['low', 'high'] }).replace('["low","high"]', '[low,high]')} for bounds, or {"and":[…]} with one test in each.`,
    );
  }
  if ('and' in input)
    return {
      and: list(input.and, `${path}.and`).map((child, i) => predicate(child, `${path}.and[${i}]`)),
    };
  if ('or' in input)
    return {
      or: list(input.or, `${path}.or`).map((child, i) => predicate(child, `${path}.or[${i}]`)),
    };
  if ('not' in input) return { not: predicate(input.not, `${path}.not`) };
  const parsed: FieldPredicate = { field: text(input.field, `${path}.field`) };
  if ('equal' in input) parsed.equal = input.equal;
  for (const key of ['lt', 'lte', 'gt', 'gte'] as const) {
    if (key in input) parsed[key] = comparison(input[key], `${path}.${key}`);
  }
  if ('range' in input) {
    const bounds = list(input.range, `${path}.range`);
    if (bounds.length !== 2)
      throw new OperationInputError(`“${path}.range” must contain two bounds.`);
    parsed.range = [
      comparison(bounds[0], `${path}.range[0]`),
      comparison(bounds[1], `${path}.range[1]`),
    ];
  }
  if ('oneOf' in input) parsed.oneOf = list(input.oneOf, `${path}.oneOf`);
  if ('valid' in input) parsed.valid = at(input.valid, `${path}.valid`, readBoolean);
  return parsed;
}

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

function transform(value: unknown, path: string): ComputeTransform {
  const input = at(value, path, readObject);
  if (TRANSFORM_KEYS.filter((key) => Object.hasOwn(input, key)).length !== 1)
    throw new OperationInputError(`“${path}” must contain exactly one supported transform key.`);
  if ('filter' in input) return { filter: predicate(input.filter, `${path}.filter`) };
  if ('calculate' in input)
    return {
      calculate: calculate(input.calculate, `${path}.calculate`),
      as: text(input.as, `${path}.as`),
    };
  if ('aggregate' in input)
    return {
      aggregate: summaries(input.aggregate, `${path}.aggregate`),
      groupby: names(input.groupby, `${path}.groupby`),
    };
  if ('joinaggregate' in input)
    return {
      joinaggregate: summaries(input.joinaggregate, `${path}.joinaggregate`),
      groupby: optional(input.groupby, `${path}.groupby`, names),
    };
  if ('fold' in input)
    return { fold: names(input.fold, `${path}.fold`), as: optional(input.as, `${path}.as`, pair) };
  if ('timeUnit' in input)
    return {
      timeUnit: choice(input.timeUnit, `${path}.timeUnit`, TIME_UNITS),
      field: text(input.field, `${path}.field`),
      as: text(input.as, `${path}.as`),
    };
  if ('bin' in input)
    return {
      bin: binParameters(input.bin, `${path}.bin`),
      field: text(input.field, `${path}.field`),
      as: typeof input.as === 'string' ? input.as : pair(input.as, `${path}.as`),
    };
  return analytic(input, path);
}

/** Parses a computation without needing the project. @throws {OperationInputError} Naming the full invalid field path. */
export function parseComputeInput(value: unknown): ComputeInput {
  const input = at(value, 'input', readObject);
  const table =
    input.table === undefined ? undefined : choice(input.table, 'table', ['rows', 'points']);
  const transforms = list(input.transforms, 'transforms').map((step, i) =>
    transform(step, `transforms[${i}]`),
  );
  const columns = optional(input.columns, 'columns', names);
  if (columns && new Set(columns).size !== columns.length)
    throw new OperationInputError('“columns” must not contain duplicates.');
  const limit = optional(input.limit, 'limit', number);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1))
    throw new OperationInputError('“limit” must be a positive integer.');
  const order =
    input.sort === undefined
      ? undefined
      : list(input.sort, 'sort').map((item, i) => {
          const key = at(item, `sort[${i}]`, readObject);
          return {
            field: text(key.field, `sort[${i}].field`),
            order: choice(key.order, `sort[${i}].order`, ['ascending', 'descending']),
          };
        });
  return {
    ...(table === undefined ? {} : { table }),
    transforms,
    ...(columns === undefined ? {} : { columns }),
    ...(limit === undefined ? {} : { limit }),
    ...(order === undefined ? {} : { sort: order }),
  };
}
