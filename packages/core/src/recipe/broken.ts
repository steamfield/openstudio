/**
 * Which source columns each recipe step reads, and the steps a source no longer has the columns
 * for. A step is broken when a column it reads is neither in the source nor written by an
 * earlier step, or when a derive output name is already available; a column that is there but of the wrong type is not broken (the recipe checks
 * refuse it as before). Steps owned by Columns are checked like any other.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { kindOf } from './kinds';
import type { RecipeStep } from './types';

/**
 * A step the source no longer fits: columns it reads are missing, in the order the step names
 * them, or names it writes are taken by columns already there. `missing` and `taken` are never
 * both empty.
 */
export interface BrokenStep {
  step: RecipeStep;
  /** The columns the step reads that are missing. */
  missing: string[];
  /** The names the step writes that a column at its place already has (a derive step's outputs). */
  taken: string[];
}

/**
 * The columns `step` reads, each once, in the order the step names them: a filter's condition
 * columns; a summary's grouping columns and then its summarized field (none for a count); a
 * sort's key columns; a stack's folded columns; every field a derive transform names.
 * @throws Never.
 */
export function stepColumns(step: RecipeStep): string[] {
  return kindOf(step).reads(step);
}

/**
 * The steps of `recipe`, in recipe order, that read a column missing from `source` and not
 * written by an earlier step, or whose derived output names are taken at that position.
 * Each result names its missing reads and taken writes. Empty when every step can run.
 * @throws Never.
 */
export function brokenSteps(source: DataRow[], recipe: readonly RecipeStep[]): BrokenStep[] {
  let available: ReadonlySet<string> = new Set(source.flatMap(Object.keys));
  const broken: BrokenStep[] = [];
  const context = { source, stackKeys: new Set<string>() };
  for (const step of recipe) {
    const missing = stepColumns(step).filter((column) => !available.has(column));
    const taken =
      step.kind === 'derive'
        ? kindOf(step)
            .writes(step, context)
            .filter((name) => available.has(name))
        : [];
    if (missing.length || taken.length) broken.push({ step, missing, taken });
    available = kindOf(step).columns(step, available, context);
  }
  return broken;
}
