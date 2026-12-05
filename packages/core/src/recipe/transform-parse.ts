/**
 * Parses one model-written OpenChart transform into a checked transform, naming the full field
 * path of anything wrong. `compute_rows` accepts every key here; a derive step accepts only the
 * row-preserving ones.
 */

import type {
  AggregateTransform,
  BinTransform,
  CalculateTransform,
  FilterTransform,
  FoldTransform,
  JoinAggregateTransform,
  TimeUnitTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';

function notImplemented(..._inputs: unknown[]): never {
  throw new Error('not implemented');
}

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
  | FoldTransform;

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
  return notImplemented(value, path, keys);
}
