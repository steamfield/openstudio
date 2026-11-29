/** Runs ordered recipe steps over the source rows. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../errors';
import { filterPredicate } from './filter';
import { groupIdentityField, type SummarizeRecipeStep, summarizeTransform } from './summarize';
import type { RecipeStep } from './types';

/**
 * Filters and summarizes the source rows in step order without mutating them.
 * @throws Error when there is more than one summarize step.
 * @throws TypeError when a cell cannot be converted to text or a grouping value cannot be
 * serialized as JSON.
 */
export function runRecipe(source: DataRow[], steps: readonly RecipeStep[]): DataRow[] {
  let rows = source;
  let summarized = false;
  for (const step of steps) {
    if (step.kind === 'filter') {
      rows = rows.filter(filterPredicate(step));
      continue;
    }
    if (summarized) throw new ProjectFormatError('A recipe can have only one summarize step.');
    rows = summarizeRows(rows, step, source);
    summarized = true;
  }
  return rows;
}

function summarizeRows(rows: DataRow[], step: SummarizeRecipeStep, source: DataRow[]): DataRow[] {
  // A filter can hide rows that contain reserved names. Use the full source to name the fields.
  const { transform } = summarizeTransform(step, source);
  const identityField = groupIdentityField(source);
  return runTransforms(rows, [transform]).map((row) => ({
    ...row,
    [identityField]: JSON.stringify([
      transform,
      step.groupby.map((key) => [typeof row[key], row[key] ?? null]),
    ]),
  }));
}
