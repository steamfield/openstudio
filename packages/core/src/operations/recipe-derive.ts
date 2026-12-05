/**
 * `recipe.derive`: add a derive step at the end of the recipe's tail, or edit one in place by id.
 * Label "Add the step “Derived: …”" or "Edit the step “Derived: …”". The result's notice gives the
 * prepared row count before and after ("945 → 250 prepared rows").
 */

import type { DeriveTransform } from '../recipe/types';
import { callInput, defineOperation } from './define';
import type { AnyOperationDef } from './types';

/** A `recipe.derive` input: the transform to save, and the id of the derive step to edit. */
export interface DeriveInput {
  id?: string;
  transform: DeriveTransform;
}

/** Phase 3 lane a implements this operation. */
function notImplemented(..._inputs: unknown[]): never {
  throw new Error('The recipe.derive operation is not implemented yet.');
}

/** The derive operation, in the registry through `AREA_OPERATIONS`. */
export const recipeDeriveOperations = [
  defineOperation({
    name: 'recipe.derive',
    callInput: callInput<DeriveInput>(),
    parse: (input: unknown): DeriveInput => notImplemented(input),
    label: (input: DeriveInput) => notImplemented(input),
    run: (project, input: DeriveInput, context) => notImplemented(project, input, context),
  }),
] as const satisfies readonly AnyOperationDef[];
