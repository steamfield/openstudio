/**
 * The prepared rows a chart keeps while a recipe step is broken, and the helpers that take hidden
 * columns out of prepared rows. A broken step stops the recipe from running, so the rows already
 * in `spec.data` stay, minus what the author hid or removed from the source since.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { StudioProjectV2 } from './project-format/types';
import { brokenSteps } from './recipe/broken';
import { summaryField } from './recipe/summarize';
import type { RecipeStep } from './recipe/types';
import { chartColumns } from './shipped-data';
import type { SupportedSpec } from './spec-kind';

/** The columns `project.columns` marks hidden, which never reach the prepared rows. */
export function hiddenColumns(project: StudioProjectV2): ReadonlySet<string> {
  const entries = Object.entries(project.columns ?? {});
  return new Set(entries.filter(([, meta]) => meta.hidden === true).map(([column]) => column));
}

/**
 * The rows without `columns`. Runs after the recipe, so a step can still read a hidden column.
 */
export function withoutColumns(rows: DataRow[], columns: ReadonlySet<string>): DataRow[] {
  if (!columns.size) return rows;
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([column]) => !columns.has(column))),
  );
}

/** The row identity field `spec` keeps, whose values are not source columns. */
function identityField(spec: SupportedSpec): string | undefined {
  if (!('type' in spec)) return spec.encoding.key?.field;
  return spec.type === 'table' ? spec.rowKey : undefined;
}

/** The columns the steps of `recipe` write: a stack's key and value, a summary's measure. */
function writtenColumns(source: DataRow[], recipe: readonly RecipeStep[]): string[] {
  return recipe.flatMap((step) => {
    if (step.kind === 'stack') return [step.key, step.value];
    return step.kind === 'summarize' ? [summaryField(source, step)] : [];
  });
}

/**
 * The columns of the last good rows that only they still have: not in the source, not written by
 * a step, not read by the chart and not the row identity. A column the author deleted or a
 * replace dropped is one; so is a column only the broken step read.
 */
function columnsGoneFromSource(project: StudioProjectV2, recipe: readonly RecipeStep[]): string[] {
  const { spec, source } = project;
  const present = new Set([
    ...source.flatMap(Object.keys),
    ...chartColumns(spec),
    ...writtenColumns(source, recipe),
    ...Object.entries(spec.fields ?? {}).flatMap(([field, meta]) =>
      meta.role === 'identity' ? [field] : [],
    ),
    ...[identityField(spec)].flatMap((field) => (field === undefined ? [] : [field])),
  ]);
  return [...new Set(spec.data.flatMap(Object.keys))].filter((column) => !present.has(column));
}

/**
 * The rows `project.spec` keeps while a step is broken: the last good rows, without the columns
 * now hidden and the columns gone from the source. Values are never refreshed from the source.
 */
export function lastGoodRows(project: StudioProjectV2, recipe: readonly RecipeStep[]): DataRow[] {
  const dropped = new Set([...hiddenColumns(project), ...columnsGoneFromSource(project, recipe)]);
  return withoutColumns(project.spec.data, dropped);
}

/**
 * Whether `recipe` has broken steps (columns the source lacks) and every one of them is a step
 * the project already holds unchanged. That is the state a replace, a reload or a source edit
 * leaves; a new or edited step that reads a missing column is refused instead.
 */
export function keepsBrokenSteps(project: StudioProjectV2, recipe: readonly RecipeStep[]): boolean {
  const broken = brokenSteps(project.source, recipe);
  if (!broken.length) return false;
  const held = new Set(project.recipe.map((step) => JSON.stringify(step)));
  return broken.every(({ step }) => held.has(JSON.stringify(step)));
}
