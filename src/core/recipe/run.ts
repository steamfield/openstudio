/** Runs ordered recipe steps over the source rows. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../errors';
import { filterPredicate } from './filter';
import { sortRows } from './sort';
import { stackRows } from './stack';
import { groupIdentityField, type SummarizeRecipeStep, summarizeTransform } from './summarize';
import type { RecipeStep } from './types';

/**
 * Filters, sorts, stacks and summarizes the source rows in step order without mutating them.
 * @param sourceKey - The source identity field a stack's row identities carry, if the source has one.
 * @throws {ProjectFormatError} When there is more than one summarize step.
 * @throws TypeError when a cell cannot be converted to text or a grouping value cannot be
 * serialized as JSON.
 */
export function runRecipe(
  source: DataRow[],
  steps: readonly RecipeStep[],
  sourceKey?: string,
): DataRow[] {
  let rows = source;
  let summarized = false;
  for (const step of steps) {
    switch (step.kind) {
      case 'filter':
        rows = rows.filter(filterPredicate(step));
        break;
      case 'sort':
        rows = sortRows(rows, step);
        break;
      case 'stack':
        rows = stackRows(rows, step, sourceKey);
        break;
      case 'summarize':
        if (summarized) throw new ProjectFormatError('A recipe can have only one summarize step.');
        rows = summarizeRows(rows, step, source);
        summarized = true;
        break;
    }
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
