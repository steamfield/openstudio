/** The summarize step kind: its saved shape, columns, run, label and rename. */

import type { StepKind, StepOf } from './types';

function notImplemented(): never {
  throw new Error('not implemented');
}

/** The `summarize` step kind. */
export const summarizeKind: StepKind<StepOf<'summarize'>> = {
  kind: 'summarize',
  isFields: notImplemented,
  reads: notImplemented,
  writes: notImplemented,
  after: notImplemented,
  run: notImplemented,
  label: notImplemented,
  renamed: notImplemented,
};
