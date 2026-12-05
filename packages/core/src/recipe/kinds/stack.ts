/** The stack step kind: its saved shape, columns, run, label and rename. */

import type { StepKind, StepOf } from './types';

function notImplemented(): never {
  throw new Error('not implemented');
}

/** The `stack` step kind. */
export const stackKind: StepKind<StepOf<'stack'>> = {
  kind: 'stack',
  isFields: notImplemented,
  reads: notImplemented,
  writes: notImplemented,
  after: notImplemented,
  run: notImplemented,
  label: notImplemented,
  renamed: notImplemented,
};
