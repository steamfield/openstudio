/** Parses filter predicates and their comparison values. */
import type { FieldPredicate, FilterPredicate, RelativeTimeRef } from '@opendata-ai/openchart-core';
import { inferField } from '../document';
import { readBoolean, readObject } from '../operations/define';
import { OperationInputError } from '../operations/types';
import type { RELATIVE_TIME_UNITS } from './transform-parse';
import { at, choice, list, number, text } from './transform-readers';

const COMPARISONS = ['equal', 'lt', 'lte', 'gt', 'gte', 'range', 'oneOf', 'valid'];

/** "a, b or c": the list as a sentence, for messages the model reads. */
function spoken(items: readonly string[], conjunction: string): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`;
}

function comparison(
  value: unknown,
  path: string,
  units: readonly (typeof RELATIVE_TIME_UNITS)[number][],
): number | RelativeTimeRef {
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
    unit: choice(relative.unit, `${path}.unit`, units),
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

/** Parses a filter predicate with full field paths.
 * @throws {OperationInputError} When a predicate or its fields are invalid.
 */
export function predicate(
  value: unknown,
  path: string,
  units: readonly (typeof RELATIVE_TIME_UNITS)[number][],
): FilterPredicate {
  const input = at(value, path, readObject);
  checkTests(input, path);
  if ('and' in input)
    return {
      and: list(input.and, `${path}.and`).map((child, i) =>
        predicate(child, `${path}.and[${i}]`, units),
      ),
    };
  if ('or' in input)
    return {
      or: list(input.or, `${path}.or`).map((child, i) =>
        predicate(child, `${path}.or[${i}]`, units),
      ),
    };
  if ('not' in input) return { not: predicate(input.not, `${path}.not`, units) };
  return fieldPredicate(input, path, units);
}

function checkTests(input: Record<string, unknown>, path: string): void {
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
}

function fieldPredicate(
  input: Record<string, unknown>,
  path: string,
  units: readonly (typeof RELATIVE_TIME_UNITS)[number][],
): FieldPredicate {
  const parsed: FieldPredicate = { field: text(input.field, `${path}.field`) };
  if ('equal' in input) parsed.equal = input.equal;
  for (const key of ['lt', 'lte', 'gt', 'gte'] as const) {
    if (key in input) parsed[key] = comparison(input[key], `${path}.${key}`, units);
  }
  if ('range' in input) {
    const bounds = list(input.range, `${path}.range`);
    if (bounds.length !== 2)
      throw new OperationInputError(`“${path}.range” must contain two bounds.`);
    parsed.range = [
      comparison(bounds[0], `${path}.range[0]`, units),
      comparison(bounds[1], `${path}.range[1]`, units),
    ];
  }
  if ('oneOf' in input) parsed.oneOf = list(input.oneOf, `${path}.oneOf`);
  if ('valid' in input) parsed.valid = at(input.valid, `${path}.valid`, readBoolean);
  return parsed;
}
