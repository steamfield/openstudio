/** Rebuilds the visualization from an ordered recipe and its source rows. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { markOf } from './chart-type';
import { assertCompositionObservations } from './composition';
import { ProjectFormatError } from './errors';
import type { StudioProjectV2 } from './project-format/types';
import { runRecipe } from './recipe/run';
import { groupIdentityField, summaryField } from './recipe/summarize';
import type { RecipeStep, SummarizeStep } from './recipe/types';
import type { SupportedSpec } from './spec-kind';

interface PreparedSummary {
  step: SummarizeStep;
  groupKey: string;
  outputField: string;
  unchanged: boolean;
}

/**
 * Checks that each step reads columns available at that point in the recipe.
 * @throws Error when a step reads missing fields or uses invalid summary groupings.
 */
function checkRecipeFields(source: DataRow[], recipe: RecipeStep[]): void {
  let available = new Set(source.flatMap(Object.keys));
  for (const step of recipe) {
    if (step.kind === 'filter') {
      if (step.conditions.some(({ column }) => !available.has(column)))
        throw new ProjectFormatError('The filter field is missing from the source.');
      continue;
    }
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
    available = new Set([...groupby, summaryField(source, step), groupIdentityField(source)]);
  }
}

function summaryOf(recipe: RecipeStep[]): SummarizeStep | undefined {
  const step = recipe.find((step) => step.kind === 'summarize');
  if (!step) return undefined;
  const { kind, groupby, field, op } = step;
  return { kind, groupby, field, op };
}

function preparedFields(
  project: StudioProjectV2,
  summary: PreparedSummary | undefined,
): Record<string, FieldMetadata> | undefined {
  if (!summary) return project.sourceFields;
  // Deliberate edits keep their meaning until the author changes the aggregation.
  if (summary.unchanged) return project.spec.fields;
  const { step, outputField, groupKey } = summary;
  const measure: FieldMetadata =
    step.op === 'count'
      ? { type: 'number', unit: 'rows', measure: 'row-count' }
      : { ...project.sourceFields?.[step.field], type: 'number' };
  return Object.fromEntries([
    ...step.groupby.map((key) => [key, project.sourceFields?.[key] ?? {}]),
    [outputField, measure],
    [groupKey, { type: 'text', role: 'identity' }],
  ]);
}

function preparedIdentity(
  { spec, sourceKey }: StudioProjectV2,
  summary: PreparedSummary | undefined,
): string | undefined {
  if (!summary) return sourceKey;
  if (!summary.unchanged) return summary.groupKey;
  if (!('type' in spec)) return spec.encoding.key?.field;
  return spec.type === 'table' ? spec.rowKey : undefined;
}

function withPreparedRows(
  project: StudioProjectV2,
  data: DataRow[],
  summary: PreparedSummary | undefined,
  available: ReadonlySet<string>,
): SupportedSpec {
  const spec = { ...project.spec, data, fields: preparedFields(project, summary) };
  const identity = preparedIdentity(project, summary);
  if (!('type' in spec)) {
    spec.encoding = { ...spec.encoding };
    if (identity) spec.encoding.key = { field: identity, type: 'nominal' };
    else delete spec.encoding.key;
    return spec;
  }
  if (spec.type !== 'table') return spec;
  const columns = (project.sourceColumns ?? spec.columns).filter(({ key }) => available.has(key));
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
 * Rebuilds the spec with prepared rows, metadata, and identity fields. Hidden columns are left out
 * of the prepared rows after the recipe runs, so a step may still read them.
 * @throws Error when steps, output fields, transforms, or chart observations are incompatible.
 * @throws TypeError when cells cannot be converted to text or chart data cannot be serialized.
 */
export function prepareSpec(project: StudioProjectV2, recipe: RecipeStep[]): SupportedSpec {
  checkRecipeFields(project.source, recipe);
  const step = summaryOf(recipe);
  const summary = step && {
    step,
    groupKey: groupIdentityField(project.source),
    outputField: summaryField(project.source, step),
    unchanged: JSON.stringify(step) === JSON.stringify(summaryOf(project.recipe)),
  };
  const hidden = hiddenColumns(project);
  const data = withoutColumns(runRecipe(project.source, recipe), hidden);
  const available = new Set(
    (summary
      ? [...summary.step.groupby, summary.outputField]
      : project.source.flatMap(Object.keys)
    ).filter((column) => !hidden.has(column)),
  );
  const spec = withPreparedRows(project, data, summary, available);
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
