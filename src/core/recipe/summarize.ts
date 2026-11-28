import type { AggregateTransform, DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** The summarize step: the aggregate transform it runs and the column it writes. Pure. */

/** A recipe step of kind `summarize`. */
export type SummarizeRecipeStep = Extract<RecipeStep, { kind: 'summarize' }>;

/**
 * The aggregate transform `step` runs over `source`, and the name of the column
 * it writes: the summarized field, or "Row count" for a count (prefixed with
 * "_" until it names no source column).
 */
export function summarizeTransform(
  _step: SummarizeRecipeStep,
  _source: DataRow[],
): { transform: AggregateTransform; outputField: string } {
  throw new Error('not implemented');
}
