/**
 * The columns one encoding channel reads: its field, a sort field, and the fields a condition
 * tests. Shared by the chart and map column readers in `shipped-data.ts` and
 * `shipped-map-columns.ts`.
 */

import { isPlainObject } from './project-format/fields';

function predicateColumns(predicate: unknown): string[] {
  if (!isPlainObject(predicate)) return [];
  if (typeof predicate.field === 'string') return [predicate.field];
  if (Array.isArray(predicate.and)) return predicate.and.flatMap(predicateColumns);
  if (Array.isArray(predicate.or)) return predicate.or.flatMap(predicateColumns);
  return predicateColumns(predicate.not);
}

function conditionColumns(condition: unknown, drawnOnly: boolean): string[] {
  if (!isPlainObject(condition)) return [];
  const inputs = predicateColumns(condition.test);
  const fields = drawnOnly ? [] : inputs;
  if (inputs.length && typeof condition.field === 'string') fields.push(condition.field);
  return fields;
}

/**
 * The columns `channel` reads. With `drawnOnly`, only the ones whose values are drawn: a
 * condition's tested fields and a sort field are left out.
 */
export function channelColumns(channel: unknown, drawnOnly: boolean): string[] {
  if (!isPlainObject(channel)) return [];
  const { condition, field, sort } = channel;
  if (condition !== undefined)
    return (Array.isArray(condition) ? condition : [condition]).flatMap((entry) =>
      conditionColumns(entry, drawnOnly),
    );
  if (typeof field !== 'string') return [];
  return !drawnOnly && isPlainObject(sort) && typeof sort.field === 'string'
    ? [field, sort.field]
    : [field];
}

/** The columns a tooltip channel, or a list of them, reads. */
export function tooltipColumns(tooltip: unknown, drawnOnly: boolean): string[] {
  return (Array.isArray(tooltip) ? tooltip : [tooltip]).flatMap((channel) =>
    channelColumns(channel, drawnOnly),
  );
}
