/** Builds the aggregate transform and names the fields a summary writes. */

import type { AggregateTransform, DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep, SummarizeStep } from './types';

/** A recipe step of kind `summarize`. */
export type SummarizeRecipeStep = Extract<RecipeStep, { kind: 'summarize' }>;

/** Names the summary identity field without shadowing any source column. */
export function groupIdentityField(source: DataRow[]): string {
  const fields = new Set(source.flatMap(Object.keys));
  let key = '_studioGroup';
  while (fields.has(key)) key = `_${key}`;
  return key;
}

/** Names the summary measure, reserving a new source-independent column for a count. */
export function summaryField(
  source: DataRow[],
  summary: Pick<SummarizeStep, 'field' | 'op'>,
): string {
  if (summary.op !== 'count') return summary.field;
  const names = new Set(source.flatMap(Object.keys));
  let field = 'Row count';
  while (names.has(field)) field = `_${field}`;
  return field;
}

/**
 * The aggregate transform `step` runs over `source`, and the name of the column
 * it writes: the summarized field, or "Row count" for a count (prefixed with
 * "_" until it names no source column).
 */
export function summarizeTransform(
  step: SummarizeRecipeStep,
  source: DataRow[],
): { transform: AggregateTransform; outputField: string } {
  const { groupby, field, op } = step;
  const outputField = summaryField(source, step);
  return { transform: { aggregate: [{ field, op, as: outputField }], groupby }, outputField };
}
