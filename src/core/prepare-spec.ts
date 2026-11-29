/** Rebuilds the visualization from an ordered recipe and its source rows. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { markOf } from './chart-type';
import { assertCompositionObservations } from './composition';
import { fieldType } from './document';
import { ProjectFormatError } from './errors';
import type { StudioProjectV2 } from './project-format/types';
import { brokenSteps } from './recipe/broken';
import { runRecipe } from './recipe/run';
import { stackedColumns, stackedFields } from './recipe/stack';
import { checkRecipeFields } from './recipe/step-fields';
import { groupIdentityField, summaryField } from './recipe/summarize';
import type { RecipeStep, SummarizeStep } from './recipe/types';
import type { SupportedSpec } from './spec-kind';

interface PreparedSummary {
  step: SummarizeStep;
  groupKey: string;
  outputField: string;
  unchanged: boolean;
}

function summaryOf(recipe: RecipeStep[]): SummarizeStep | undefined {
  const step = recipe.find((step) => step.kind === 'summarize');
  if (!step) return undefined;
  const { kind, groupby, field, op } = step;
  return { kind, groupby, field, op };
}

/**
 * The columns, field metadata and row identity the recipe's stacks leave for its summary and the
 * chart. Without a stack these are the source's columns and fields, and no identity.
 */
interface StackedShape {
  columns: Set<string>;
  fields: Record<string, FieldMetadata> | undefined;
  /** The last stack's identity field, which replaces the source key as each row's identity. */
  identity?: string;
  /** The key and value columns the stacks write, in recipe order. */
  written: string[];
}

/** What the stacks before the summary leave, walking them in recipe order. */
function stackedShape(project: StudioProjectV2, recipe: readonly RecipeStep[]): StackedShape {
  let shape: StackedShape = {
    columns: new Set(project.source.flatMap(Object.keys)),
    fields: project.sourceFields,
    written: [],
  };
  for (const step of recipe) {
    if (step.kind === 'summarize') break;
    if (step.kind !== 'stack') continue;
    const { columns, identity } = stackedColumns(shape.columns, step);
    const valueType = fieldType(project.source, step.columns[0] ?? '', shape.fields);
    const fields = stackedFields(shape.fields ?? {}, step, identity, valueType);
    shape = { columns, fields, identity, written: [...shape.written, step.key, step.value] };
  }
  return shape;
}

function preparedFields(
  project: StudioProjectV2,
  summary: PreparedSummary | undefined,
  stacked: StackedShape,
): Record<string, FieldMetadata> | undefined {
  if (!summary) return stacked.fields;
  // Deliberate edits keep their meaning until the author changes the aggregation.
  if (summary.unchanged) return project.spec.fields;
  const { step, outputField, groupKey } = summary;
  const measure: FieldMetadata =
    step.op === 'count'
      ? { type: 'number', unit: 'rows', measure: 'row-count' }
      : { ...stacked.fields?.[step.field], type: 'number' };
  return Object.fromEntries([
    ...step.groupby.map((key) => [key, stacked.fields?.[key] ?? {}]),
    [outputField, measure],
    [groupKey, { type: 'text', role: 'identity' }],
  ]);
}

function preparedIdentity(
  { spec, sourceKey }: StudioProjectV2,
  summary: PreparedSummary | undefined,
  stacked: StackedShape,
): string | undefined {
  // A stack repeats the source key once per folded column, so its own identity takes over.
  if (!summary) return stacked.identity ?? sourceKey;
  if (!summary.unchanged) return summary.groupKey;
  if (!('type' in spec)) return spec.encoding.key?.field;
  return spec.type === 'table' ? spec.rowKey : undefined;
}

function withPreparedRows(
  project: StudioProjectV2,
  data: DataRow[],
  summary: PreparedSummary | undefined,
  available: ReadonlySet<string>,
  stacked: StackedShape,
): SupportedSpec {
  const spec = { ...project.spec, data, fields: preparedFields(project, summary, stacked) };
  const identity = preparedIdentity(project, summary, stacked);
  if (!('type' in spec)) {
    spec.encoding = { ...spec.encoding };
    if (identity) spec.encoding.key = { field: identity, type: 'nominal' };
    else delete spec.encoding.key;
    return spec;
  }
  if (spec.type !== 'table') return spec;
  const columns = (project.sourceColumns ?? spec.columns).filter(({ key }) => available.has(key));
  for (const key of stacked.written)
    if (available.has(key) && !columns.some((column) => column.key === key))
      columns.push({ key, label: key, sortable: true });
  if (summary && !columns.some(({ key }) => key === summary.outputField)) {
    const key = summary.outputField;
    columns.push({ key, label: key, sortable: true });
  }
  return { ...spec, rowKey: identity, columns };
}

function referencedFields(value: unknown, fields: Set<string>): void {
  if (!value || typeof value !== 'object') return;
  if ('field' in value && typeof value.field === 'string') fields.add(value.field);
  for (const child of Object.values(value)) referencedFields(child, fields);
}

/**
 * Checks referenced fields and chart observations after rebuilding the spec.
 * @throws Error when preparation removes referenced fields, conflicts with authored transforms,
 * or creates overlapping observations.
 * @throws TypeError when chart data cannot be serialized.
 */
function checkVisualization(
  project: StudioProjectV2,
  spec: SupportedSpec,
  summary: PreparedSummary | undefined,
  available: ReadonlySet<string>,
): void {
  if ('type' in spec) {
    if (spec.type === 'table' || (!project.source.length && spec.points?.data.length)) return;
  }
  // A second grouping ahead of an authored transform would change its meaning.
  if (summary && !('type' in spec) && spec.transform?.length)
    throw new ProjectFormatError(
      'This chart already has an authored transform pipeline. Start from its source table to create a new summary.',
    );
  // Authored transform outputs need not exist in source rows.
  if (!('transform' in spec) || !spec.transform?.length) {
    const referenced = new Set<string>();
    referencedFields(spec.encoding, referenced);
    const missing = [...referenced].filter(
      (field) => !available.has(field) && field !== summary?.groupKey,
    );
    if (missing.length)
      throw new ProjectFormatError(
        `Preparation removes fields used by this visualization: ${missing.join(', ')}. Include them in Group by, or change to a table first.`,
      );
  }
  if (
    !('type' in spec) &&
    !spec.transform?.length &&
    JSON.stringify(spec.data) !== JSON.stringify(project.spec.data)
  ) {
    assertCompositionObservations(markOf(spec), spec.encoding, spec.data);
  }
}

/** The columns `project.columns` marks hidden, which never reach the prepared rows. */
function hiddenColumns(project: StudioProjectV2): ReadonlySet<string> {
  const entries = Object.entries(project.columns ?? {});
  return new Set(entries.filter(([, meta]) => meta.hidden === true).map(([column]) => column));
}

/**
 * The rows without `columns`. Runs after the recipe, so a step can still read a hidden column.
 */
function withoutColumns(rows: DataRow[], columns: ReadonlySet<string>): DataRow[] {
  if (!columns.size) return rows;
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([column]) => !columns.has(column))),
  );
}

/**
 * Whether `recipe` has broken steps (columns the source lacks) and every one of them is a step
 * the project already holds unchanged. That is the state a replace, a reload or a source edit
 * leaves; a new or edited step that reads a missing column is refused instead.
 */
function keepsBrokenSteps(project: StudioProjectV2, recipe: readonly RecipeStep[]): boolean {
  const broken = brokenSteps(project.source, recipe);
  if (!broken.length) return false;
  const held = new Set(project.recipe.map((step) => JSON.stringify(step)));
  return broken.every(({ step }) => held.has(JSON.stringify(step)));
}

/**
 * Rebuilds the spec with prepared rows, metadata, and identity fields. Hidden columns are left out
 * of the prepared rows after the recipe runs, so a step may still read them. While a step the
 * project already holds is broken (it reads a column the source no longer has), the recipe does
 * not run and the current spec comes back as it is, with the last good rows in `spec.data`.
 * @throws Error when steps, output fields, transforms, or chart observations are incompatible,
 *   including a new or edited step that reads a missing column.
 * @throws TypeError when cells cannot be converted to text or chart data cannot be serialized.
 */
export function prepareSpec(project: StudioProjectV2, recipe: RecipeStep[]): SupportedSpec {
  if (keepsBrokenSteps(project, recipe)) return project.spec;
  checkRecipeFields(project.source, recipe);
  const step = summaryOf(recipe);
  const summary = step && {
    step,
    groupKey: groupIdentityField(project.source),
    outputField: summaryField(project.source, step),
    unchanged: JSON.stringify(step) === JSON.stringify(summaryOf(project.recipe)),
  };
  const hidden = hiddenColumns(project);
  const data = withoutColumns(runRecipe(project.source, recipe, project.sourceKey), hidden);
  const stacked = stackedShape(project, recipe);
  const available = new Set(
    (summary ? [...summary.step.groupby, summary.outputField] : [...stacked.columns]).filter(
      (column) => !hidden.has(column),
    ),
  );
  const spec = withPreparedRows(project, data, summary, available, stacked);
  checkVisualization(project, spec, summary, available);
  return spec;
}

/**
 * Rebuilds the saved rows and keeps the rest of the authored spec, as a saved project is read.
 * @throws Error when the recipe cannot run or the resulting spec is invalid.
 * @throws TypeError when recipe cells cannot be converted to text or serialized.
 */
export function checkedPreparedSpec(project: StudioProjectV2, recipe: RecipeStep[]): SupportedSpec {
  const spec = { ...project.spec, data: prepareSpec(project, recipe).data };
  const checked = validateSpec(spec);
  if (!checked.valid)
    throw new ProjectFormatError(checked.errors.map((error) => error.message).join('\n'));
  return spec;
}
