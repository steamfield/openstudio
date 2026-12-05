/** The step-kind registry: every kind's module, looked up by `step.kind`. */

import type { RecipeStep } from '../types';
import { deriveKind } from './derive';
import { filterKind } from './filter';
import { sortKind } from './sort';
import { stackKind } from './stack';
import { summarizeKind } from './summarize';
import type { StepKind, StepKinds, StepOf } from './types';

/** Every step kind's module. */
export const STEP_KINDS: StepKinds = {
  filter: filterKind,
  summarize: summarizeKind,
  sort: sortKind,
  stack: stackKind,
  derive: deriveKind,
};

/** The module for `step`'s kind, typed for that step. Never throws for a typed step. */
export function kindOf<S extends RecipeStep>(step: S): StepKind<StepOf<S['kind']>> {
  return STEP_KINDS[step.kind] as StepKind<StepOf<S['kind']>>;
}
