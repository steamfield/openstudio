/** Reads and writes Studio projects and applies their recipes to the authored visualization. */

import type { DataRow, VizSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from './chart-type';
import { groupsRows } from './chart-types/build-base';
import { columnsFold } from './chart-types/columns-fold';
import { checkImportSize } from './document';
import { ImportRefusedError, ProjectFormatError } from './errors';
import { checkedPreparedSpec, prepareSpec } from './prepare-spec';
import { withAnnotationIds } from './project-format/annotation-ids';
import {
  checkColumnMeta,
  checkColumnTotals,
  checkSourceReading,
} from './project-format/column-meta';
import { isPlainObject } from './project-format/fields';
import { parseEnvelope } from './project-format/parse';
import { MAX_PROJECT_BYTES, serializeProjectWithSize } from './project-format/saved-text';
import type { StudioProjectV2 } from './project-format/types';
import { type Preparation, stepsFromPreparation } from './recipe/legacy';
import { reshapesRows } from './recipe/order';
import { runRecipe } from './recipe/run';
import { stackOutputs } from './recipe/stack';
import type { RecipeStep } from './recipe/types';
import { keepFilteredColors } from './series-style';
import { chartOf, isSupported, tableOf } from './spec-kind';
import { reconcileTotals, rememberDerivedTotals } from './table/total-selection';

export { newProject } from './project-format/new-project';
export {
  MAX_PROJECT_BYTES,
  projectFileText,
  projectFileWithSize,
  type SerializedProject,
  savedFormatVersion,
  serializeProjectWithSize,
} from './project-format/saved-text';
export { validateProjectSpec } from './project-format/validate-spec';
export type { Preparation } from './recipe/legacy';
export { type ReplacedSource, replacedSource, replaceSource } from './replace-source';

/** The current Studio project envelope. */
export type StudioProject = StudioProjectV2;

/**
 * Serializes a Studio project as JSON. A bundled map is written without its boundaries, which
 * `attachGeography` puts back after the project is opened, and a map at format version 3
 * (`savedFormatVersion`).
 * @throws ImportRefusedError when the serialized project exceeds the project size limit.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function serializeProject(project: StudioProject): string {
  return serializeProjectWithSize(project).body;
}

/**
 * Runs version 1 preparation over source rows, including drafts used for previews.
 * @throws TypeError when a cell cannot be converted to text or a grouping value cannot be
 * serialized as JSON.
 */
export function prepareRows(source: DataRow[], preparation: Preparation): DataRow[] {
  return runRecipe(source, stepsFromPreparation(preparation));
}

/**
 * Applies a recipe and updates the visualization's rows and field metadata.
 * @throws ProjectFormatError when the recipe uses unavailable or incompatible fields, changes an
 * authored transform pipeline, or creates overlapping observations.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function prepareProject(project: StudioProject, recipe: RecipeStep[]): StudioProject {
  const spec = prepareSpec(project, recipe);
  const before = chartOf(project.spec);
  const chart = chartOf(spec);
  if (
    before &&
    chart &&
    recipe.some((step) => step.kind === 'filter' && !project.recipe.includes(step))
  )
    return { ...project, recipe, spec: keepFilteredColors(before, chart) };
  return { ...project, recipe, spec };
}

/**
 * Recovers a Studio project from its envelope or a legacy plain spec.
 * @throws SyntaxError when the text contains invalid JSON.
 * @throws NewerProjectError when the envelope uses a newer format or an unknown kind from a newer writer.
 * @throws ProjectUpgradeError when version 1 cannot be upgraded.
 * @throws ImportRefusedError when the project exceeds a size or row limit.
 * @throws ProjectFormatError when the project fails validation.
 * @throws TypeError when recipe cells cannot be converted to text or serialized.
 */
export function parseProject(text: string): StudioProject {
  if (new Blob([text]).size > MAX_PROJECT_BYTES)
    throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
  const value: unknown = JSON.parse(text);
  const envelope = isPlainObject(value) && value.format === 'openchart-studio';
  if (!envelope) checkImportSize(text);
  const project = parseEnvelope(value);
  if (project.columns !== undefined) checkColumnMeta(project.columns);
  if (project.sourceReading !== undefined) checkSourceReading(project.sourceReading);
  if (!envelope || value.version === 1) return project;
  return { ...project, spec: checkedPreparedSpec(project, project.recipe) };
}

/**
 * Updates the visualization and its chart type while retaining the source and recipe.
 * @throws ProjectFormatError when the spec is unsupported or has malformed annotation lists.
 */
export function updateSpec(project: StudioProject, spec: VizSpec): StudioProject {
  if (!isSupported(spec)) throw new ProjectFormatError('Choose a chart, map, or table.');
  if ('type' in spec && spec.type === 'table') {
    checkColumnTotals(spec.columns);
    spec = reconcileTotals(project, spec);
  }
  // A summary or a stack gives the spec rows of another shape, so its fields and key are not the
  // source's and must not replace them.
  const reshaped = reshapesRows(project.recipe);
  const available = new Set(project.spec.data.flatMap(Object.keys));
  const sourceKeys = new Set(project.source.flatMap(Object.keys));
  const stacked = stackOutputs(project.recipe);
  for (const key of stacked) sourceKeys.delete(key);
  project = rememberDerivedTotals(project, tableOf(spec), sourceKeys);
  const sourceColumns =
    'type' in spec && spec.type === 'table'
      ? [
          // Summary-derived columns such as "Row count" exist only in the prepared rows.
          ...spec.columns.filter((column) => sourceKeys.has(column.key)),
          ...(reshaped ? (project.sourceColumns ?? []) : []).filter(
            (column) =>
              stacked.has(column.key) ||
              (!available.has(column.key) && !spec.columns.some((next) => next.key === column.key)),
          ),
        ]
      : project.sourceColumns;
  const sourceFields = reshaped ? project.sourceFields : spec.fields;
  // A folded or grouped mark cannot supply the source identity.
  const sourceKey =
    reshaped || groupsRows(spec) || columnsFold(spec)
      ? project.sourceKey
      : 'type' in spec
        ? spec.type === 'table'
          ? spec.rowKey
          : project.sourceKey
        : spec.encoding.key?.field;
  const source = project.spec.chrome?.source;
  const nextSource = spec.chrome?.source;
  const nextText = typeof nextSource === 'string' ? nextSource : nextSource?.text;
  const origin = project.dataOrigin;
  const creditChanged =
    origin &&
    !origin.originalCredit &&
    typeof source === 'object' &&
    source?.href === origin.url &&
    source.text?.trim() &&
    source.text !== nextText;
  return {
    ...project,
    ...(creditChanged && { dataOrigin: { ...origin, originalCredit: source.text } }),
    spec: withAnnotationIds(spec),
    chartType: deriveChartType(spec),
    sourceColumns,
    sourceFields,
    sourceKey,
  };
}

/** The row address: a hidden identity when present, otherwise the chart's source key. */
export function sourceIdentityField(project: StudioProject): string | undefined {
  return lockedIdentityField(project) ?? project.sourceKey;
}

/** The hidden identity column authors cannot see or edit; a visible chart key is ordinary data. */
export function lockedIdentityField({
  sourceKey,
  sourceFields,
}: StudioProject): string | undefined {
  if (sourceKey && sourceFields?.[sourceKey]?.role === 'identity') return sourceKey;
  return Object.keys(sourceFields ?? {}).find(
    (field) => sourceFields?.[field]?.role === 'identity',
  );
}
