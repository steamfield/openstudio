/**
 * The check `recipe.setFilter` runs before it records a filter: its columns exist and it keeps a
 * row, judged on the new step alone while the project holds steps that are already broken.
 */

import type { StudioProject } from '../project';
import { brokenSteps } from '../recipe/broken';
import { runRecipe } from '../recipe/run';
import { proposedRecipeShape } from '../recipe/step-fields';
import type { RecipeStep } from '../recipe/types';
import { OperationRefusedError } from './types';

/** The refusal for a filter whose conditions keep no row. */
const NO_ROWS_SENTENCE = 'No rows match this filter. Change a condition or match any condition.';

/**
 * Refuses `step` in the recipe `next` when it reads a missing column or keeps no row. Steps the
 * project already holds may be broken: the Error model records edits beside them and keeps the
 * last good rows, so the check retains their outputs without validating their fields.
 * @throws {ProjectFormatError} With the filter sentence when its column is missing.
 * @throws {OperationRefusedError} When no row is kept and no held step is broken.
 */
export function checkNewFilter(
  project: StudioProject,
  next: readonly RecipeStep[],
  step: RecipeStep,
): void {
  proposedRecipeShape(project, next);
  const heldBroken = brokenSteps(project.source, next).filter(
    ({ step: broken }) => broken !== step,
  );
  if (!heldBroken.length && !runRecipe(project.source, next, project.sourceKey).length)
    throw new OperationRefusedError(NO_ROWS_SENTENCE);
}
