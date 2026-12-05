/**
 * The one column model for OpenChart transforms: which columns a transform reads, which it
 * writes, and which columns are left after it. Shipped data, `compute_rows` and derive steps all
 * read transforms through this module.
 */

import type { Transform } from '@opendata-ai/openchart-core';
import type { FieldType } from '../import/types';

function notImplemented(..._inputs: unknown[]): never {
  throw new Error('not implemented');
}

/** One column a transform reads. */
export interface TransformRead {
  field: string;
  /** Where the transform names it, as a parser path ("transforms[0].calculate.field"), under the `path` given. */
  path: string;
  /** Whether the transform reads the column as numbers (a calculate operand, a sum, a diff). */
  numeric: boolean;
  /** False for a name the transform carries but ignores (a window `rank`'s field). */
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
  return notImplemented(transform, path);
}

/** The columns `transform` writes, in the order it names them. */
export function transformWrites(transform: Transform): TransformWrite[] {
  return notImplemented(transform);
}

/**
 * The columns left after `transform`: an aggregate keeps only its groupby columns, a fold drops
 * the folded columns, and every write is added.
 */
export function columnsAfterTransform(
  columns: ReadonlySet<string>,
  transform: Transform,
): Set<string> {
  return notImplemented(columns, transform);
}
