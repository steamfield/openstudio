/**
 * The one column model for OpenChart transforms: which columns a transform reads, which it
 * writes, and which columns are left after it. Shipped data, `compute_rows` and derive steps all
 * read transforms through this module.
 */

import type { FilterPredicate, Transform } from '@opendata-ai/openchart-core';
import type { FieldType } from '../import/types';

/** One column a transform reads. */
export interface TransformRead {
  field: string;
  /** Where the transform names it, as a parser path ("transforms[0].calculate.field"), under the `path` given. */
  path: string;
  /** Whether the transform reads the column as numbers (a calculate operand, a sum, a diff). */
  numeric: boolean;
  /** False for a name the transform carries but ignores (an analytic `rank`'s field). */
  used: boolean;
}

/** One column a transform writes. */
export interface TransformWrite {
  name: string;
  /** The column this one's values come from, when it has one (a fold's value, a lag), for type and format. */
  field?: string;
  /** The type the written values have when the transform fixes it ('number' for a sum); undefined to infer from the rows. */
  type?: FieldType;
}

/**
 * The columns `transform` reads, in the order it names them, repeats kept.
 * @param path - The parser path of the transform itself; each read's `path` extends it.
 */
export function transformReads(transform: Transform, path: string): TransformRead[] {
  if ('filter' in transform) return predicateReads(transform.filter, `${path}.filter`);
  if ('calculate' in transform) {
    const { field, field2 } = transform.calculate;
    return [
      read(field, `${path}.calculate.field`, true),
      ...(field2 === undefined ? [] : [read(field2, `${path}.calculate.field2`, true)]),
    ];
  }
  if ('fold' in transform)
    return transform.fold.map((field, i) => read(field, `${path}.fold[${i}]`));
  if ('density' in transform)
    return [read(transform.density, `${path}.density`), ...groupReads(transform.groupby, path)];
  if ('bin' in transform || 'timeUnit' in transform)
    return [read(transform.field, `${path}.field`, 'bin' in transform)];
  // Phase 2 lane d models downsample; until then it reads and writes nothing here.
  if ('downsample' in transform) return [];
  if (
    !('aggregate' in transform) &&
    !('joinaggregate' in transform) &&
    !(ANALYTIC_KEY in transform)
  )
    return [];
  const kind =
    'aggregate' in transform
      ? 'aggregate'
      : 'joinaggregate' in transform
        ? 'joinaggregate'
        : ANALYTIC_KEY;
  const summaries =
    'aggregate' in transform
      ? transform.aggregate
      : 'joinaggregate' in transform
        ? transform.joinaggregate
        : transform.window;
  return [
    ...summaries.map((item, i) =>
      read(
        item.field,
        `${path}.${kind}[${i}].field`,
        'aggregate' in transform || 'joinaggregate' in transform
          ? !['count', 'distinct'].includes(item.op)
          : ['diff', 'pct_change', 'cumsum'].includes(item.op),
        !['count', 'rank'].includes(item.op),
      ),
    ),
    ...groupReads(transform.groupby, path),
    ...('sort' in transform
      ? transform.sort.map((key, i) => read(key.field, `${path}.sort[${i}].field`))
      : []),
  ];
}

const ANALYTIC_KEY = Object.keys({ window: true })[0];

function read(field: string, path: string, numeric = false, used = true): TransformRead {
  return { field, path, numeric, used };
}

function predicateReads(predicate: FilterPredicate, path: string): TransformRead[] {
  if ('and' in predicate)
    return predicate.and.flatMap((child, i) => predicateReads(child, `${path}.and[${i}]`));
  if ('or' in predicate)
    return predicate.or.flatMap((child, i) => predicateReads(child, `${path}.or[${i}]`));
  if ('not' in predicate) return predicateReads(predicate.not, `${path}.not`);
  return [read(predicate.field, `${path}.field`)];
}

function groupReads(groupby: string[] | undefined, path: string): TransformRead[] {
  return (groupby ?? []).map((field, i) => read(field, `${path}.groupby[${i}]`));
}

/** The columns `transform` writes, in the order it names them. */
export function transformWrites(transform: Transform): TransformWrite[] {
  if ('filter' in transform) return [];
  if ('density' in transform)
    return (transform.as ?? ['value', 'density']).map((name) => ({ name }));
  if ('fold' in transform) {
    const [key, value] = transform.as ?? ['key', 'value'];
    return [
      { name: key, field: transform.fold[0], type: 'text' },
      { name: value, field: transform.fold[0] },
    ];
  }
  if ('calculate' in transform)
    return [{ name: transform.as, field: transform.calculate.field, type: 'number' }];
  if (
    'timeUnit' in transform &&
    ['yearmonth', 'yearmonthdate', 'monthdate', 'hoursminutes'].includes(transform.timeUnit)
  )
    return [{ name: transform.as, field: transform.field }];
  if ('bin' in transform || 'timeUnit' in transform)
    return (typeof transform.as === 'string' ? [transform.as] : transform.as).map((name) => ({
      name,
      field: transform.field,
      type: 'number',
    }));
  // Phase 2 lane d models downsample; until then it reads and writes nothing here.
  if ('downsample' in transform) return [];
  if (
    !('aggregate' in transform) &&
    !('joinaggregate' in transform) &&
    !(ANALYTIC_KEY in transform)
  )
    return [];
  const summaries =
    'aggregate' in transform
      ? transform.aggregate
      : 'joinaggregate' in transform
        ? transform.joinaggregate
        : transform.window;
  return summaries.map((item) => ({
    name: item.as,
    field: ['count', 'distinct', 'rank'].includes(item.op) ? undefined : item.field,
    type: ['lag', 'lead', 'first_value'].includes(item.op) ? undefined : 'number',
  }));
}

/**
 * The columns left after `transform`: an aggregate keeps only its groupby columns, a fold drops
 * the folded columns, and every write is added.
 */
export function columnsAfterTransform(
  columns: ReadonlySet<string>,
  transform: Transform,
): Set<string> {
  const next = new Set(
    'aggregate' in transform ? transform.groupby.filter((name) => columns.has(name)) : columns,
  );
  if ('fold' in transform) for (const name of transform.fold) next.delete(name);
  for (const { name } of transformWrites(transform)) next.add(name);
  return next;
}
