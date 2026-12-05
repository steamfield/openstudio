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
 * Walks the recipe once, returning the shape after each step and at its end.
 * @throws ProjectFormatError when a step reads a missing column or writes a taken name.
 * @throws TypeError when a stacked cell cannot be converted to text to infer its type.
 */
export function recipeShape(
  source: DataRow[],
  recipe: readonly RecipeStep[],
  fields?: FieldMeta,
  sourceKey?: string,
): { shapes: StepShape[]; final: StepShape } {
  let final: StepShape = {
    columns: new Set(source.flatMap(Object.keys)),
    fields,
    identity: sourceKey,
  };
  const shapes: StepShape[] = [];
  const context = { source, sourceKey, stackKeys: new Set<string>() };
  for (const step of recipe) {
    final = kindOf(step).after(step, final, context);
    shapes.push(final);
  }
  return { shapes, final };
}

/**
 * Checks that each recipe step reads available columns and writes allowed names.
 * @throws ProjectFormatError with the step kind's refusal sentence.
 * @throws TypeError when a stacked cell cannot be converted to text to infer its type.
 */
export function checkRecipeFields(
  source: DataRow[],
  recipe: readonly RecipeStep[],
  fields?: FieldMeta,
): void {
  recipeShape(source, recipe, fields);
}
