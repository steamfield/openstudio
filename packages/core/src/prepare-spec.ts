/** Rebuilds the visualization from an ordered recipe and its source rows. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { markOf } from './chart-type';
import { columnsFold } from './chart-types/columns-fold';
import { assertCompositionObservations, encodingRows } from './composition';
import { ProjectFormatError } from './errors';
import { keyedOnRegions, pointsShareMapRows } from './geography/predicates';
import { withRegionKeys } from './geography/prepare';
import { type GeographyMatch, REGION_KEY_FIELD } from './geography/types';
import { hiddenColumns, lastGoodRows, withoutColumns, writtenColumns } from './last-good-rows';
import type { StudioProjectV2 } from './project-format/types';
import { brokenSteps, stepColumns } from './recipe/broken';
import type { StepShape } from './recipe/kinds/types';
import { checkStepOrder, isDerive } from './recipe/order';
import { runRecipe } from './recipe/run';
import { proposedRecipeShape } from './recipe/step-fields';
import { groupIdentityField, summaryField } from './recipe/summarize';
import type { RecipeStep, SummarizeStep } from './recipe/types';
import { mapOf, type SupportedSpec } from './spec-kind';

interface PreparedSummary {
  step: SummarizeStep;
  groupKey: string;
  outputField: string;
  unchanged: boolean;
}

function summaryOf(recipe: RecipeStep[]): SummarizeStep | undefined {
  const step = recipe.find((step) => step.kind === 'summarize');
  if (!step) return undefined;
  const { kind, groupby, field, op, period } = step;
  return period ? { kind, groupby, field, op, period } : { kind, groupby, field, op };
}

/** Preserve authored summary metadata, discarding old derived outputs before adding current ones. */
function preparedFields(
  project: StudioProjectV2,
  recipe: readonly RecipeStep[],
  summary: PreparedSummary | undefined,
  shape: StepShape,
): Record<string, FieldMetadata> | undefined {
  if (!summary?.unchanged) return shape.fields;
  const previous = new Set(writtenColumns(project.source, project.recipe.filter(isDerive)));
  const derived = writtenColumns(project.source, recipe.filter(isDerive));
  if (!previous.size && !derived.length) return project.spec.fields;
  return Object.fromEntries([
    ...Object.entries(project.spec.fields ?? {}).filter(([name]) => !previous.has(name)),
    ...derived.map((name) => [name, shape.fields?.[name] ?? { type: 'number' }]),
  ]);
}

/** The shape's identity, except that an unchanged summary keeps the identity the author chose. */
function preparedIdentity(
  { spec }: StudioProjectV2,
  summary: PreparedSummary | undefined,
  shape: StepShape,
): string | undefined {
  if (!summary?.unchanged) return shape.identity;
  if (!('type' in spec)) return spec.encoding.key?.field;
  return spec.type === 'table' ? spec.rowKey : undefined;
}

/**
 * The match settings when the project's map is keyed on `Region id` and matches its places, the
 * one case its rows get the column; undefined for anything else.
 */
function regionKeyMatch(project: StudioProjectV2): GeographyMatch | undefined {
  return keyedOnRegions(project.spec) ? project.geography?.match : undefined;
}

/**
 * Refuses a matched map whose source or recipe already has a `Region id` column, which the
 * matched keys would overwrite.
 * @throws ProjectFormatError when the source or a step writes `Region id`.
 */
function checkRegionKeyIsFree(project: StudioProjectV2, recipe: readonly RecipeStep[]): void {
  const columns = new Set([
    ...project.source.flatMap(Object.keys),
    ...writtenColumns(project.source, recipe),
  ]);
  if (columns.has(REGION_KEY_FIELD))
    throw new ProjectFormatError(
      '“Region id” is the name the map gives its matched regions. Use another column name.',
    );
}

/** `rows` with each row's matched feature id when `regionKeyMatch` holds, else `rows`. */
function regionKeyedRows(project: StudioProjectV2, rows: DataRow[]): DataRow[] {
  const map = mapOf(project.spec);
  const match = regionKeyMatch(project);
  return map && match ? withRegionKeys(rows, match, map.geo) : rows;
}

/**
 * `spec` drawing `rows`, keyed to their regions when the map matches places. A symbol map's
 * points get the same rows, since OpenChart reads a points layer only from its own `data`; keying
 * them here, once, means the two can never differ.
 */
function withMapRows(
  project: StudioProjectV2,
  spec: SupportedSpec,
  rows: DataRow[],
): SupportedSpec {
  const keyed = regionKeyedRows(project, rows);
  const map = mapOf(spec);
  // Whether the points drew the map's rows is read from the spec as it was, before these rows.
  if (!map?.points || !pointsShareMapRows(project.spec)) return { ...spec, data: keyed };
  return { ...map, data: keyed, points: { ...map.points, data: keyed } };
}

function withPreparedRows(
  project: StudioProjectV2,
  data: DataRow[],
  available: ReadonlySet<string>,
  shape: StepShape,
  written: readonly string[],
): SupportedSpec {
  const spec = { ...project.spec, data, fields: shape.fields };
  const identity = shape.identity;
  if (!('type' in spec)) {
    spec.encoding = { ...spec.encoding };
    if (identity && !columnsFold(spec)) spec.encoding.key = { field: identity, type: 'nominal' };
    else delete spec.encoding.key;
    return spec;
  }
  if (spec.type !== 'table') return withMapRows(project, spec, data);
  const columns = (project.sourceColumns ?? spec.columns).filter(({ key }) => available.has(key));
  for (const key of written)
    if (available.has(key) && !columns.some((column) => column.key === key))
      columns.push({ key, label: key, sortable: true });
  return { ...spec, rowKey: identity, columns };
}

function referencedFields(value: unknown, fields: Set<string>): void {
  if (!value || typeof value !== 'object') return;
  if ('field' in value && typeof value.field === 'string') fields.add(value.field);
  for (const child of Object.values(value)) referencedFields(child, fields);
}

/** A symbol map's point channels when its points draw the prepared rows, which must hold them. */
function sharedPointChannels(spec: SupportedSpec): object | undefined {
  const points = mapOf(spec)?.points;
  if (!points || !pointsShareMapRows(spec)) return undefined;
  const { data: _rows, ...channels } = points;
  return channels;
}

/**
 * Checks referenced fields and chart observations after rebuilding the spec.
 * @throws Error when preparation removes referenced fields, conflicts with authored transforms,
 * creates overlapping observations, or OpenChart cannot run authored transforms.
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
    referencedFields(sharedPointChannels(spec), referenced);
    const missing = [...referenced].filter(
      (field) => !available.has(field) && field !== summary?.groupKey,
    );
    if (missing.length)
      throw new ProjectFormatError(
        `Preparation removes fields used by this visualization: ${missing.join(', ')}. Include them in Group by, or change to a table first.`,
      );
  }
  if (!('type' in spec) && JSON.stringify(spec.data) !== JSON.stringify(project.spec.data)) {
    assertCompositionObservations(markOf(spec), spec.encoding, encodingRows(spec));
  }
}

/**
 * Refuses derive reads that could copy hidden values into published outputs.
 * @throws ProjectFormatError when a derive step reads a hidden column.
 */
function checkHiddenDeriveReads(project: StudioProjectV2, recipe: readonly RecipeStep[]): void {
  const hidden = hiddenColumns(project);
  for (const step of recipe.filter(isDerive)) {
    const field = stepColumns(step).find((name) => hidden.has(name));
    if (field) throw new ProjectFormatError(`${field} is hidden. Show it before deriving from it.`);
  }
}

/**
 * Rebuilds the spec with prepared rows, metadata, and identity fields. Hidden columns are left out
 * of the prepared rows after the recipe runs, so filters and summaries may still read them. While a
 * step the project already holds is broken (it reads a column the source no longer has), the recipe does
 * not run and the current spec comes back with its last good rows in `spec.data`, less the
 * columns now hidden or gone from the source.
 * @throws Error when steps, output fields, transforms, or chart observations are incompatible,
 *   including a new or edited step that reads a missing column.
 * @throws TypeError when cells cannot be converted to text or chart data cannot be serialized.
 */
export function prepareSpec(project: StudioProjectV2, recipe: RecipeStep[]): SupportedSpec {
  checkHiddenDeriveReads(project, recipe);
  checkStepOrder(recipe);
  // A matched map refuses the column even while keyed elsewhere, since it may be keyed on it next.
  if (mapOf(project.spec) && project.geography?.match) checkRegionKeyIsFree(project, recipe);
  const { final } = proposedRecipeShape(project, recipe);
  if (brokenSteps(project.source, recipe).length)
    return withMapRows(project, project.spec, lastGoodRows(project, recipe));

  const step = summaryOf(recipe);
  const summary = step && {
    step,
    groupKey: groupIdentityField(project.source),
    outputField: summaryField(project.source, step),
    unchanged: JSON.stringify(step) === JSON.stringify(summaryOf(project.recipe)),
  };
  const hidden = hiddenColumns(project);
  const data = withoutColumns(runRecipe(project.source, recipe, project.sourceKey), hidden);
  const shape = {
    ...final,
    fields: preparedFields(project, recipe, summary, final),
    identity: preparedIdentity(project, summary, final),
  };
  // A matched map's key column is written after the recipe, so the visualization may read it.
  const available = new Set([
    ...[...final.columns].filter((column) => !hidden.has(column)),
    ...(regionKeyMatch(project) ? [REGION_KEY_FIELD] : []),
  ]);
  const spec = withPreparedRows(
    project,
    data,
    available,
    shape,
    writtenColumns(project.source, recipe),
  );
  checkVisualization(project, spec, summary, available);
  return spec;
}

/**
 * Rebuilds the saved rows and keeps the rest of the authored spec, as a saved project is read.
 * @throws Error when the recipe cannot run or the resulting spec is invalid.
 * @throws TypeError when recipe cells cannot be converted to text or serialized.
 */
export function checkedPreparedSpec(project: StudioProjectV2, recipe: RecipeStep[]): SupportedSpec {
  const prepared = prepareSpec(project, recipe);
  // A symbol map saved with its rows once gets its points' copy back with the rows.
  const points = pointsShareMapRows(project.spec) ? mapOf(prepared)?.points : undefined;
  const spec = { ...project.spec, data: prepared.data, ...(points ? { points } : {}) };
  const checked = validateSpec(spec);
  if (!checked.valid)
    throw new ProjectFormatError(checked.errors.map((error) => error.message).join('\n'));
  return spec;
}
