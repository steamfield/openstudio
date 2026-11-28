/** Reads and writes Studio projects and applies their recipes to the authored visualization. */

import type {
  AggregateOp,
  DataRow,
  FieldMetadata,
  TableSpec,
  VizSpec,
} from '@opendata-ai/openchart-core';
import {
  migrateSpecV8,
  runTransforms,
  type ValidationResult,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { deriveChartType } from './chart-type';
import { assertCompositionObservations } from './composition';
import { checkImportSize, fieldType, MAX_IMPORT_ROWS } from './document';
import { isPlainObject, isPlainObjectList, isStringList } from './project-format/fields';
import { parseEnvelope } from './project-format/parse';
import type { StudioProjectV2 } from './project-format/types';
import { APP_VERSION } from './project-format/version';
import { stepsFromPreparation } from './recipe/legacy';
import { runRecipe } from './recipe/run';
import { groupIdentityField, summaryField } from './recipe/summarize';
import type { RecipeStep, SummarizeStep, SummaryOp } from './recipe/types';
import { isSupported, type SupportedSpec } from './spec-kind';

/** The filter and summary used by version 1 files and the Data step draft. */
export interface Preparation {
  filter?: { field: string; value: string };
  summary?: {
    groupby: string[];
    field: string;
    op: Extract<AggregateOp, 'sum' | 'mean' | 'min' | 'max' | 'count'>;
  };
}
/** The current Studio project envelope. */
export type StudioProject = StudioProjectV2;

/** The former envelope, read only to upgrade it to version 2. */
interface StudioProjectV1 {
  format: 'openchart-studio';
  version: 1;
  spec: SupportedSpec;
  source: DataRow[];
  sourceKey?: string;
  sourceColumns?: TableSpec['columns'];
  sourceFields?: Record<string, FieldMetadata>;
  preparation: Preparation;
}
/**
 * Starts a project from an authored spec, using its data as the source.
 * @throws Error when the spec is outside the supported chart, map, and table types.
 */
export function newProject(spec: VizSpec): StudioProject {
  if (!isSupported(spec)) throw new Error('Choose a chart, map, or table.');
  return {
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: deriveChartType(spec),
    spec,
    source: spec.data,
    sourceKey:
      'type' in spec ? (spec.type === 'table' ? spec.rowKey : undefined) : spec.encoding.key?.field,
    sourceFields: spec.fields,
    sourceColumns: 'type' in spec && spec.type === 'table' ? spec.columns : undefined,
    recipe: [],
  };
}

/** The maximum serialized project size in bytes. */
export const MAX_PROJECT_BYTES = 20_000_000;

/**
 * Serializes a Studio project as JSON.
 * @throws Error when the serialized project exceeds the project size limit.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function serializeProject(project: StudioProject): string {
  const text = JSON.stringify({ ...project, writtenBy: APP_VERSION });
  if (new Blob([text]).size > MAX_PROJECT_BYTES)
    throw new Error('This project exceeds 20 MB. Reduce the source data before saving.');
  return text;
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
 * Checks that each recipe step can read the columns available at that point.
 * @throws Error when a step reads missing fields or uses invalid summary groupings.
 */
function checkRecipeFields(source: DataRow[], recipe: RecipeStep[]): void {
  let available = new Set(source.flatMap(Object.keys));
  for (const step of recipe) {
    if (step.kind === 'filter') {
      if (step.conditions.some(({ column }) => !available.has(column)))
        throw new Error('The filter field is missing from the source.');
      continue;
    }
    const { groupby, field, op } = step;
    if (
      !groupby.length ||
      new Set(groupby).size !== groupby.length ||
      groupby.includes(field) ||
      (op !== 'count' && !available.has(field)) ||
      groupby.some((key) => !available.has(key))
    )
      throw new Error('Choose distinct, available grouping fields and a separate summary field.');
    available = new Set([...groupby, summaryField(source, step), groupIdentityField(source)]);
  }
}

function summaryOf(recipe: RecipeStep[]): SummarizeStep | undefined {
  const step = recipe.find((step) => step.kind === 'summarize');
  if (!step) return undefined;
  const { kind, groupby, field, op } = step;
  return { kind, groupby, field, op };
}

/**
 * Applies a recipe and updates the visualization's rows and field metadata.
 * @throws Error when the recipe uses unavailable or incompatible fields, changes an
 * authored transform pipeline, or creates overlapping observations.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function prepareProject(project: StudioProject, recipe: RecipeStep[]): StudioProject {
  checkRecipeFields(project.source, recipe);
  const summary = summaryOf(recipe);
  const groupKey = groupIdentityField(project.source);
  const outputField = summary ? summaryField(project.source, summary) : '';
  const data = runRecipe(project.source, recipe);
  let fields = summary
    ? (Object.fromEntries([
        ...summary.groupby.map((key) => [key, project.sourceFields?.[key] ?? {}]),
        [
          outputField,
          {
            ...(summary.op === 'count' ? {} : project.sourceFields?.[summary.field]),
            type: 'number',
            ...(summary.op === 'count' ? { unit: 'rows', measure: 'row-count' } : {}),
          },
        ],
        [groupKey, { type: 'text', role: 'identity' }],
      ]) as Record<string, FieldMetadata>)
    : project.sourceFields;
  const sameSummary =
    summary && JSON.stringify(summary) === JSON.stringify(summaryOf(project.recipe));
  // Values recompute, but deliberate metadata/identity edits keep their meaning
  // until the author changes the aggregation itself.
  if (sameSummary) fields = project.spec.fields;
  let spec = { ...project.spec, data, fields } as SupportedSpec;
  const identity = sameSummary
    ? 'type' in project.spec
      ? project.spec.type === 'table'
        ? project.spec.rowKey
        : undefined
      : project.spec.encoding.key?.field
    : summary
      ? groupKey
      : project.sourceKey;
  if (!('type' in spec)) {
    const encoding = { ...spec.encoding };
    if (identity) encoding.key = { field: identity, type: 'nominal' };
    else delete encoding.key;
    spec = { ...spec, encoding } as SupportedSpec;
  } else if (spec.type === 'table') {
    const available = new Set(
      summary ? [...summary.groupby, outputField] : project.source.flatMap(Object.keys),
    );
    spec = {
      ...spec,
      rowKey: identity,
      columns: (project.sourceColumns ?? spec.columns).filter((col) => available.has(col.key)),
    };
    if (summary && !spec.columns.some((column) => column.key === outputField))
      spec.columns.push({ key: outputField, label: outputField, sortable: true });
  }
  const pointsOnly =
    'type' in spec && spec.type === 'map' && !project.source.length && spec.points?.data.length;
  if (!('type' in spec) || (spec.type === 'map' && !pointsOnly)) {
    const available = new Set(
      summary ? [...summary.groupby, outputField, groupKey] : project.source.flatMap(Object.keys),
    );
    const referenced: string[] = [];
    const visit = (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      if ('field' in value && typeof value.field === 'string') referenced.push(value.field);
      for (const child of Object.values(value)) visit(child);
    };
    visit(spec.encoding);
    const missing = [...new Set(referenced.filter((field) => !available.has(field)))];
    // Authored transform outputs need not exist in source rows, but applying a
    // second grouping operation ahead of that pipeline would change its meaning.
    if (summary && !('type' in spec) && spec.transform?.length)
      throw new Error(
        'This chart already has an authored transform pipeline. Start from its source table to create a new summary.',
      );
    if (missing.length && (!('transform' in spec) || !spec.transform?.length))
      throw new Error(
        `Preparation removes fields used by this visualization: ${missing.join(', ')}. Include them in Group by, or change to a table first.`,
      );
  }
  if (
    !('type' in spec) &&
    !spec.transform?.length &&
    JSON.stringify(spec.data) !== JSON.stringify(project.spec.data)
  ) {
    assertCompositionObservations(
      typeof spec.mark === 'string' ? spec.mark : spec.mark.type,
      spec.encoding,
      spec.data,
    );
  }
  return { ...project, recipe, spec };
}
/** Validate a spec, migrating removed v8 fields when loading older documents. */
export function validateProjectSpec(input: unknown): ValidationResult {
  const result = validateSpec(input);
  if (result.valid || !result.errors.some((error) => error.suggestion?.includes('migrateSpecV8')))
    return result;
  try {
    return validateSpec(migrateSpecV8(input, { styling: 'v9' }).spec);
  } catch {
    return result;
  }
}
/**
 * Recovers a Studio project from its envelope or a legacy plain spec.
 * @throws SyntaxError when the text contains invalid JSON.
 * @throws NewerProjectError when the envelope was saved in a newer format.
 * @throws ProjectUpgradeError when version 1 cannot be upgraded.
 * @throws Error when the project exceeds a limit or fails validation.
 * @throws TypeError when recipe cells cannot be converted to text or serialized.
 */
export function parseProject(text: string): StudioProject {
  if (new Blob([text]).size > MAX_PROJECT_BYTES)
    throw new Error('Choose a Studio project smaller than 20 MB.');
  const value: unknown = JSON.parse(text);
  const envelope = isPlainObject(value) && value.format === 'openchart-studio';
  if (!envelope) checkImportSize(text);
  const project = parseEnvelope(value);
  if (envelope && value.version === 2)
    return { ...project, spec: checkedPreparedSpec(project, project.recipe) };
  return project;
}

const SUMMARY_OPS: readonly SummaryOp[] = ['sum', 'mean', 'min', 'max', 'count'];

/**
 * Reads the filter and summary fields of a version 1 envelope.
 * @throws Error when the saved preparation, filter or summary has the wrong shape.
 */
function readPreparation(value: unknown): Preparation {
  if (!isPlainObject(value)) throw new Error('The project preparation is invalid.');
  const preparation: Preparation = {};
  const { filter, summary } = value;
  if (filter) {
    if (
      !isPlainObject(filter) ||
      typeof filter.field !== 'string' ||
      typeof filter.value !== 'string'
    )
      throw new Error('The saved filter is invalid.');
    preparation.filter = { field: filter.field, value: filter.value };
  }
  if (summary) {
    const op = isPlainObject(summary) && SUMMARY_OPS.find((op) => op === summary.op);
    if (
      !op ||
      !isPlainObject(summary) ||
      !isStringList(summary.groupby) ||
      !summary.groupby.length ||
      typeof summary.field !== 'string'
    )
      throw new Error('The saved summary is invalid.');
    preparation.summary = { field: summary.field, groupby: summary.groupby, op };
  }
  return preparation;
}

/**
 * Reads a version 1 envelope and reconstructs its prepared rows before migration.
 * @throws Error when the envelope, spec, source, metadata or preparation is invalid.
 * @throws TypeError when preparation needs to convert a cell to text and cannot.
 */
export function parseV1Project(value: unknown): StudioProjectV1 {
  if (!isPlainObject(value) || value.format !== 'openchart-studio' || value.version !== 1)
    throw new Error('This Studio project version is not supported.');
  const result = validateProjectSpec(value.spec);
  if (!result.valid || !result.normalized || !isSupported(result.normalized))
    throw new Error(
      result.errors.map((error) => error.message).join('\n') ||
        'Choose a valid chart, map, or table document.',
    );
  if (result.normalized.data.length > MAX_IMPORT_ROWS)
    throw new Error('Studio accepts up to 20,000 rows.');
  const { source, sourceKey, sourceColumns, sourceFields } = value;
  if (!isPlainObjectList(source) || source.length > MAX_IMPORT_ROWS)
    throw new Error('The project source data is invalid.');
  if (sourceKey !== undefined && typeof sourceKey !== 'string')
    throw new Error('The source identity field is invalid.');
  const preparation = readPreparation(value.preparation);
  const sourceSpec = validateSpec({
    type: 'table',
    data: source,
    fields: sourceFields,
    columns: sourceColumns ?? [],
  });
  if (
    !sourceSpec.valid ||
    !sourceSpec.normalized ||
    !('type' in sourceSpec.normalized) ||
    sourceSpec.normalized.type !== 'table'
  )
    throw new Error('The project field metadata is invalid.');
  const sourceMetadata = {
    source,
    sourceKey,
    sourceFields: sourceSpec.normalized.fields,
    sourceColumns: sourceColumns == null ? undefined : sourceSpec.normalized.columns,
  };
  const project = { ...newProject(result.normalized), ...sourceMetadata };
  return {
    format: 'openchart-studio',
    version: 1,
    ...sourceMetadata,
    preparation,
    spec: checkedPreparedSpec(project, stepsFromPreparation(preparation)),
  };
}

/**
 * Rebuilds the saved rows and keeps the rest of the authored spec.
 * @throws Error when the recipe cannot run or the resulting spec is invalid.
 * @throws TypeError when recipe cells cannot be converted to text or serialized.
 */
function checkedPreparedSpec(project: StudioProject, recipe: RecipeStep[]): SupportedSpec {
  const prepared = prepareProject(project, recipe);
  const spec = { ...project.spec, data: prepared.spec.data };
  const checked = validateSpec(spec);
  if (!checked.valid) throw new Error(checked.errors.map((error) => error.message).join('\n'));
  return spec;
}
/**
 * Updates the visualization and its chart type while retaining the source and recipe.
 * @throws Error when the spec is outside the supported chart, map, and table types.
 */
export function updateSpec(project: StudioProject, spec: VizSpec): StudioProject {
  if (!isSupported(spec)) throw new Error('Choose a chart, map, or table.');
  const hasSummary = project.recipe.some((step) => step.kind === 'summarize');
  const available = new Set(project.spec.data.flatMap(Object.keys));
  const sourceKeys = new Set(project.source.flatMap(Object.keys));
  const sourceColumns =
    'type' in spec && spec.type === 'table'
      ? [
          // Summary-derived columns such as "Row count" exist only in the prepared rows.
          ...spec.columns.filter((column) => sourceKeys.has(column.key)),
          ...(hasSummary ? (project.sourceColumns ?? []) : []).filter(
            (column) =>
              !available.has(column.key) && !spec.columns.some((next) => next.key === column.key),
          ),
        ]
      : project.sourceColumns;
  const sourceFields = hasSummary ? project.sourceFields : spec.fields;
  const sourceKey = hasSummary
    ? project.sourceKey
    : 'type' in spec
      ? spec.type === 'table'
        ? spec.rowKey
        : project.sourceKey
      : spec.encoding.key?.field;
  return {
    ...project,
    spec,
    chartType: deriveChartType(spec),
    sourceColumns,
    sourceFields,
    sourceKey,
  };
}

/**
 * Replaces source values while retaining the document and explicit preparation.
 * @throws Error when a mapping is incomplete or reuses a replacement column, an axis loses numeric
 * data, or the preparation cannot be applied to the new source.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function replaceSource(
  project: StudioProject,
  imported: import('./document').ImportedData,
  mapping: Record<string, string>,
): StudioProject {
  const expected = [...new Set(project.source.flatMap(Object.keys))].filter(
    (key) => project.sourceFields?.[key]?.role !== 'identity',
  );
  const resolved = expected.map((field) => [
    field,
    mapping[field] ?? (field in imported.fields ? field : ''),
  ]);
  const missing = resolved.filter(([, from]) => !from || !(from in imported.fields));
  if (missing.length)
    throw new Error(`Map the replacement fields: ${missing.map(([field]) => field).join(', ')}.`);
  if (new Set(resolved.map(([, from]) => from)).size !== resolved.length)
    throw new Error('Map each existing field to a different replacement column.');
  const key =
    project.sourceKey ??
    Object.keys(project.sourceFields ?? {}).find(
      (field) => project.sourceFields?.[field]?.role === 'identity',
    ) ??
    imported.key;
  const source = imported.rows.map((row) =>
    Object.fromEntries([
      [key, row[imported.key]],
      ...resolved.map(([to, from]) => [to, row[from]]),
    ]),
  );
  const sourceFields: Record<string, FieldMetadata> = Object.fromEntries([
    [key, { type: 'text', role: 'identity' }],
    ...resolved.map(([to, from]) => [
      to,
      { ...project.sourceFields?.[to], type: imported.fields[from] },
    ]),
  ]);
  const next = prepareProject({ ...project, source, sourceFields, sourceKey: key }, project.recipe);
  if (!('type' in next.spec)) {
    const observations = next.spec.transform
      ? runTransforms(next.spec.data, next.spec.transform)
      : next.spec.data;
    for (const axis of ['x', 'y'] as const) {
      const channel = next.spec.encoding[axis];
      if (
        channel?.type === 'quantitative' &&
        (sourceFields[channel.field]?.type ??
          fieldType(observations, channel.field, next.spec.fields)) !== 'number'
      )
        throw new Error(
          `The ${channel.field} axis needs numeric data. Correct the replacement column before importing.`,
        );
    }
  }
  return next;
}
