import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** Running a recipe: the source rows through each step in order, to the prepared rows. Pure. */

/**
 * The prepared rows: `source` filtered and summarized by `steps` in order,
 * with the same identity field and summary naming as version 1's preparation.
 * Never mutates `source`.
 */
export function runRecipe(_source: DataRow[], _steps: readonly RecipeStep[]): DataRow[] {
  throw new Error('not implemented');
}
