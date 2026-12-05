/**
 * The check `recipe.setFilter` runs before it records a filter: its columns exist and it keeps a
 * row, judged on the new step alone while the project holds steps that are already broken.
 */

import { keepsBrokenSteps } from '../last-good-rows';
import type { StudioProject } from '../project';
import { brokenSteps } from '../recipe/broken';
import { runRecipe } from '../recipe/run';
import { checkRecipeFields } from '../recipe/step-fields';
import type { RecipeStep } from '../recipe/types';
import { OperationRefusedError } from './types';

/** The refusal for a filter whose conditions keep no row. */
const NO_ROWS_SENTENCE = 'No rows match this filter. Change a condition or match any condition.';

/**
 * Refuses `step` in the recipe `next` when it reads a missing column or keeps no row. Steps the
 * project already holds may be broken: the Error model records edits beside them and keeps the
 * last good rows, so they are left out of the check and a new filter is judged on its own.
 * @throws {ProjectFormatError} With the filter sentence when its column is missing.
 * @throws {OperationRefusedError} When no row is kept and no held step is broken.
 */
export function checkNewFilter(
  project: StudioProject,
  next: readonly RecipeStep[],
  step: RecipeStep,
): void {
  if (keepsBrokenSteps(project, next)) return;
  const heldBroken = new Set(
    brokenSteps(project.source, next)
      .map((broken) => broken.step)
      .filter((broken) => broken !== step),
  );
  checkRecipeFields(
    project.source,
    next.filter((candidate) => !heldBroken.has(candidate)),
    project.sourceFields,
  );
  if (!heldBroken.size && !runRecipe(project.source, next, project.sourceKey).length)
    throw new OperationRefusedError(NO_ROWS_SENTENCE);
}
