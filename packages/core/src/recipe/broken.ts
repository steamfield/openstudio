/**
 * Which source columns each recipe step reads, and the steps a source no longer has the columns
 * for. A step is broken when a column it reads is neither in the source nor written by an
 * earlier step; a column that is there but of the wrong type is not broken (the recipe checks
 * refuse it as before). Steps owned by Columns are checked like any other.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { summaryField } from './summarize';
import type { RecipeStep } from './types';

/** A step the source lacks columns for, with those columns in the order the step names them. */
export interface BrokenStep {
  step: RecipeStep;
  /** The columns the step reads that are missing, never empty. */
  missing: string[];
}

/** The columns `step` names, in order, before removing repeats. */
function namedColumns(step: RecipeStep): string[] {
  switch (step.kind) {
    case 'filter':
      return step.conditions.map(({ column }) => column);
    case 'summarize':
      return step.op === 'count' ? step.groupby : [...step.groupby, step.field];
    case 'sort':
      return step.by.map(({ column }) => column);
    case 'stack':
      return step.columns;
  }
}

/**
 * The columns `step` reads, each once, in the order the step names them: a filter's condition
 * columns; a summary's grouping columns and then its summarized field (none for a count); a
 * sort's key columns; a stack's folded columns.
 * @throws Never.
 */
export function stepColumns(step: RecipeStep): string[] {
  return [...new Set(namedColumns(step))];
}

/** The columns `step` adds for the steps after it: a count's "Row count", a stack's key and value. */
function stepOutputs(step: RecipeStep, source: DataRow[]): string[] {
  if (step.kind === 'stack') return [step.key, step.value];
  return step.kind === 'summarize' && step.op === 'count' ? [summaryField(source, step)] : [];
}

/**
 * The steps of `recipe`, in recipe order, that read a column missing from `source` and not
 * written by an earlier step, each with the columns it misses. Empty when every step can run.
 * @throws Never.
 */
export function brokenSteps(source: DataRow[], recipe: readonly RecipeStep[]): BrokenStep[] {
  const available = new Set(source.flatMap(Object.keys));
  const broken: BrokenStep[] = [];
  for (const step of recipe) {
    const missing = stepColumns(step).filter((column) => !available.has(column));
    if (missing.length) broken.push({ step, missing });
    for (const column of stepOutputs(step, source)) available.add(column);
  }
  return broken;
}
