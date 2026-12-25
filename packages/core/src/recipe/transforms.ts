/**
 * The one column model for OpenChart transforms: which columns a transform reads, which it
 * writes, and which columns are left after it. Shipped data, `compute_rows` and derive steps all
 * read transforms through this module.
 */

import type {
  AggregateOp,
  FilterPredicate,
  Transform,
  WindowOp,
} from '@opendata-ai/openchart-core';
import type { FieldType } from '../import/types';

/** One column a transform reads. */
export interface TransformRead {
  field: string;
  /** Where the transform names it, as a parser path ("transforms[0].calculate.field"), under the `path` given. */
  path: string;
  /** Whether the transform reads the column as numbers (a calculate operand, a sum, a diff). */
  numeric: boolean;
  /** Whether the column must contain numbers or dates. */
  numericOrDate: boolean;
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

const ANALYTIC_KEY = Object.keys({ window: true })[0] as keyof { window: true };

const OP_INFO: Record<
  WindowOp | AggregateOp,
  { numeric: boolean; used: boolean; type?: FieldType }
> = {
  count: { numeric: false, used: false, type: 'number' },
  distinct: { numeric: false, used: true, type: 'number' },
  rank: { numeric: false, used: false, type: 'number' },
  lag: { numeric: false, used: true },
  lead: { numeric: false, used: true },
  first_value: { numeric: false, used: true },
  diff: { numeric: true, used: true, type: 'number' },
  pct_change: { numeric: true, used: true, type: 'number' },
  cumsum: { numeric: true, used: true, type: 'number' },
  sum: { numeric: true, used: true, type: 'number' },
  mean: { numeric: true, used: true, type: 'number' },
  min: { numeric: true, used: true, type: 'number' },
  max: { numeric: true, used: true, type: 'number' },
  median: { numeric: true, used: true, type: 'number' },
  variance: { numeric: true, used: true, type: 'number' },
  stdev: { numeric: true, used: true, type: 'number' },
  variancep: { numeric: true, used: true, type: 'number' },
  stdevp: { numeric: true, used: true, type: 'number' },
  sampleVariance: { numeric: true, used: true, type: 'number' },
  sampleStdev: { numeric: true, used: true, type: 'number' },
  q1: { numeric: true, used: true, type: 'number' },
  q3: { numeric: true, used: true, type: 'number' },
};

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
  if ('downsample' in transform) {
    const { x, y, groupby } = transform.downsample;
    const ys = typeof y === 'string' ? [y] : y;
    return [
      read(x, `${path}.downsample.x`, false, true, true),
      ...ys.map((field, i) =>
        read(field, `${path}.downsample.y${typeof y === 'string' ? '' : `[${i}]`}`, true),
      ),
      ...(groupby ?? []).map((field, i) => read(field, `${path}.downsample.groupby[${i}]`)),
    ];
  }
  if ('aggregate' in transform)
    return summaryReads(transform.aggregate, 'aggregate', transform.groupby, path);
  if ('joinaggregate' in transform)
    return summaryReads(transform.joinaggregate, 'joinaggregate', transform.groupby, path);
  if (ANALYTIC_KEY in transform)
    return [
      ...summaryReads(transform.window, ANALYTIC_KEY, transform.groupby, path),
      ...transform.sort.map((key, i) => read(key.field, `${path}.sort[${i}].field`)),
    ];
  const exhausted: never = transform;
  void exhausted;
  return [];
}

function summaryReads(
  items: { op: WindowOp | AggregateOp; field: string }[],
  kind: string,
  groupby: string[] | undefined,
  path: string,
): TransformRead[] {
  return [
    ...items.map((item, i) => {
      const info = OP_INFO[item.op];
      return read(item.field, `${path}.${kind}[${i}].field`, info.numeric, info.used);
    }),
    ...groupReads(groupby, path),
  ];
}

function read(
  field: string,
  path: string,
  numeric = false,
  used = true,
  numericOrDate = false,
): TransformRead {
  return { field, path, numeric, used, numericOrDate };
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
  if ('timeUnit' in transform) {
    if (transform.output === 'start')
      return [{ name: transform.as, field: transform.field, type: 'date' }];
    if (
      [
        'yearquarter',
        'yearweek',
        'yearmonth',
        'yearmonthdate',
        'monthdate',
        'hoursminutes',
      ].includes(transform.timeUnit)
    )
      return [{ name: transform.as, field: transform.field }];
    return [{ name: transform.as, field: transform.field, type: 'number' }];
  }
  if ('bin' in transform)
    return (typeof transform.as === 'string' ? [transform.as] : transform.as).map((name) => ({
      name,
      field: transform.field,
      type: 'number',
    }));
  if ('downsample' in transform) return [];
  if ('aggregate' in transform) return summaryWrites(transform.aggregate);
  if ('joinaggregate' in transform) return summaryWrites(transform.joinaggregate);
  if (ANALYTIC_KEY in transform) return summaryWrites(transform.window);
  const exhausted: never = transform;
  void exhausted;
  return [];
}

function summaryWrites(
  items: { op: WindowOp | AggregateOp; field: string; as: string }[],
): TransformWrite[] {
  return items.map((item) => ({
    name: item.as,
    field: !OP_INFO[item.op].used || item.op === 'distinct' ? undefined : item.field,
    type: OP_INFO[item.op].type,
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
