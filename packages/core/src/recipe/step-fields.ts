/**
 * The column check every recipe runs before it prepares: each step, by kind, reads only columns
 * available at its point in the recipe (the source's, less what earlier steps removed, plus what
 * they wrote), and a stack's new names do not collide with a column that is still there.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { groupIdentityField, summaryField } from './summarize';
import type { FilterStep, RecipeStep, SortStep, StackStep, SummarizeStep } from './types';

/** The sentence for a stack whose key or value name is empty or already a column. */
const HEADING_SENTENCE = 'Give every column a unique, nonempty heading.';

type Available = ReadonlySet<string>;

/** @throws {ProjectFormatError} When a condition reads a column that is not available. */
function filterColumns(step: FilterStep, available: Available): Available {
  if (step.conditions.some(({ column }) => !available.has(column)))
    throw new ProjectFormatError('The filter field is missing from the source.');
  return available;
}

/** @throws {ProjectFormatError} When a sort key reads a column that is not available. */
function sortColumns(step: SortStep, available: Available): Available {
  if (step.by.some(({ column }) => !available.has(column)))
    throw new ProjectFormatError('The sort field is missing from the source.');
  return available;
}

/**
 * The columns after a stack: the folded columns are gone and its key and value are there.
 * @throws {ProjectFormatError} When a folded column is not available, or the key or value name
 *   is empty, the same as the other, or a column the stack keeps.
 */
function stackColumns(step: StackStep, available: Available): Available {
  if (step.columns.some((column) => !available.has(column)))
    throw new ProjectFormatError('The stacked columns are missing from the source.');
  const kept = [...available].filter((column) => !step.columns.includes(column));
  const { key, value } = step;
  if (!key || !value || key === value || kept.includes(key) || kept.includes(value))
    throw new ProjectFormatError(HEADING_SENTENCE);
  return new Set([...kept, key, value]);
}

/**
 * The columns after a summary: its grouping columns, its output and its identity field.
 * @throws {ProjectFormatError} When the grouping columns are empty, repeated or unavailable, or
 *   the summarized field is unavailable or one of the grouping columns.
 */
function summaryColumns(step: SummarizeStep, available: Available, source: DataRow[]): Available {
  const { groupby, field, op } = step;
  if (
    !groupby.length ||
    new Set(groupby).size !== groupby.length ||
    (op !== 'count' && (groupby.includes(field) || !available.has(field))) ||
    groupby.some((key) => !available.has(key))
  )
    throw new ProjectFormatError(
      'Choose distinct, available grouping fields and a separate summary field.',
    );
  return new Set([...groupby, summaryField(source, step), groupIdentityField(source)]);
}

/**
 * Checks that each step of `recipe` reads columns available at its point in the recipe.
 * @throws {ProjectFormatError} With the step's sentence: "The filter field is missing from the
 *   source.", "The sort field is missing from the source.", "The stacked columns are missing
 *   from the source.", the heading sentence for a stack's names, or the summary's grouping
 *   sentence.
 */
export function checkRecipeFields(source: DataRow[], recipe: readonly RecipeStep[]): void {
  let available: Available = new Set(source.flatMap(Object.keys));
  for (const step of recipe) {
    switch (step.kind) {
      case 'filter':
        available = filterColumns(step, available);
        break;
      case 'sort':
        available = sortColumns(step, available);
        break;
      case 'stack':
        available = stackColumns(step, available);
        break;
      case 'summarize':
        available = summaryColumns(step, available, source);
        break;
    }
  }
}
