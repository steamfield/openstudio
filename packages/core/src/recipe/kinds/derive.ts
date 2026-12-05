/** The derive step kind: one row-preserving OpenChart transform at the recipe's tail. */

import type { StepKind, StepOf } from './types';

/** Phase 2 lane b implements this kind. */
function notImplemented(..._inputs: unknown[]): never {
  throw new Error('The derive step kind is not implemented yet.');
}

/**
 * The `derive` step kind.
 * @throws ProjectFormatError from `after` when the transform reads a column missing at its place
 *   or writes a name that is already a column.
 * @throws Error from `run` when OpenChart cannot run the transform.
 */
export const deriveKind: StepKind<StepOf<'derive'>> = {
  kind: 'derive',
  fieldNames: ['transform'],
  isFields: (step) => notImplemented(step),
  reads: (step) => notImplemented(step),
  writes: (step, context) => notImplemented(step, context),
  columns: (step, before, context) => notImplemented(step, before, context),
  after: (step, before, context) => notImplemented(step, before, context),
  run: (rows, step, context) => notImplemented(rows, step, context),
  label: (step, valueText) => notImplemented(step, valueText),
  renamed: (step, rename, context) => notImplemented(step, rename, context),
};
