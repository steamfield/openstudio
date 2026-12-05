/** The sort step kind: its saved shape, columns, run, label and rename. */

import type { StepKind, StepOf } from './types';

function notImplemented(): never {
  throw new Error('not implemented');
}

/** The `sort` step kind. */
export const sortKind: StepKind<StepOf<'sort'>> = {
  kind: 'sort',
  isFields: notImplemented,
  reads: notImplemented,
  writes: notImplemented,
  after: notImplemented,
  run: notImplemented,
  label: notImplemented,
  renamed: notImplemented,
};
