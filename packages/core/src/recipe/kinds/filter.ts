/** The filter step kind: its saved shape, columns, run, label and rename. */

import type { StepKind, StepOf } from './types';

function notImplemented(): never {
  throw new Error('not implemented');
}

/** The `filter` step kind. */
export const filterKind: StepKind<StepOf<'filter'>> = {
  kind: 'filter',
  isFields: notImplemented,
  reads: notImplemented,
  writes: notImplemented,
  after: notImplemented,
  run: notImplemented,
  label: notImplemented,
  renamed: notImplemented,
};
