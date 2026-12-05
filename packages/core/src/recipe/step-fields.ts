/**
 * The column check every recipe runs before it prepares: each step, by kind, reads only columns
 * available at its point in the recipe (the source's, less what earlier steps removed, plus what
 * they wrote), and a stack's new names do not collide with a column that is still there.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { kindOf } from './kinds';
import type { FieldMeta, StepShape } from './kinds/types';
import type { RecipeStep } from './types';

/**
 * Checks that each step of `recipe` reads columns available at its point in the recipe.
 * @throws {ProjectFormatError} With the step's sentence: "The filter field is missing from the
 *   source.", "The sort field is missing from the source.", "The stacked columns are missing
 *   from the source.", the heading sentence for a stack's names, or the summary's grouping
 *   sentence.
 * @throws TypeError when a stacked column has no type metadata and a cell cannot be converted to text.
 */
export function checkRecipeFields(
  source: DataRow[],
  recipe: readonly RecipeStep[],
  fields?: FieldMeta,
): void {
  let shape: StepShape = { columns: new Set(source.flatMap(Object.keys)), fields };
  const context = { source, stackKeys: new Set<string>() };
  for (const step of recipe) shape = kindOf(step).after(step, shape, context);
}
