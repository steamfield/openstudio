/**
 * Which source columns each recipe step reads, and the steps a source no longer has the columns
 * for. A step is broken when a column it reads is neither in the source nor written by an
 * earlier step; a column that is there but of the wrong type is not broken (the recipe checks
 * refuse it as before). Steps owned by Columns are checked like any other.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { kindOf } from './kinds';
import { stackIdentityField } from './stack';
import type { RecipeStep } from './types';

/** A step the source lacks columns for, with those columns in the order the step names them. */
export interface BrokenStep {
  step: RecipeStep;
  /** The columns the step reads that are missing, never empty. */
  missing: string[];
}

/**
 * The columns `step` reads, each once, in the order the step names them: a filter's condition
 * columns; a summary's grouping columns and then its summarized field (none for a count); a
 * sort's key columns; a stack's folded columns.
 * @throws Never.
 */
export function stepColumns(step: RecipeStep): string[] {
  return kindOf(step).reads(step);
}

/**
 * The steps of `recipe`, in recipe order, that read a column missing from `source` and not
 * written by an earlier step, each with the columns it misses. Empty when every step can run.
 * @throws Never.
 */
export function brokenSteps(source: DataRow[], recipe: readonly RecipeStep[]): BrokenStep[] {
  const available = new Set(source.flatMap(Object.keys));
  const broken: BrokenStep[] = [];
  const context = { source, stackKeys: new Set<string>() };
  for (const step of recipe) {
    const missing = stepColumns(step).filter((column) => !available.has(column));
    if (missing.length) broken.push({ step, missing });
    if (step.kind === 'stack') available.add(stackIdentityField(available));
    for (const column of kindOf(step).writes(step, context)) available.add(column);
  }
  return broken;
}
