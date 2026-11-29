/** Reads and writes Studio projects and applies their recipes to the authored visualization. */

import type { DataRow, FieldMetadata, VizSpec } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { deriveChartType } from './chart-type';
import { checkImportSize, type FieldType, fieldType, type ImportedData } from './document';
import { ImportRefusedError, ProjectFormatError } from './errors';
import { checkedPreparedSpec, prepareSpec } from './prepare-spec';
import { withAnnotationIds } from './project-format/annotation-ids';
import { checkColumnMeta } from './project-format/column-meta';
import { isPlainObject } from './project-format/fields';
import { parseEnvelope } from './project-format/parse';
import type { ColumnMeta, StudioProjectV2 } from './project-format/types';
import { APP_VERSION } from './project-format/version';
import { cellText, columnFormat, readValue } from './reading/cells';
import { isPercentFormat } from './reading/numbers';
import type { ColumnFormat } from './reading/types';
import { type Preparation, stepsFromPreparation } from './recipe/legacy';
import { runRecipe } from './recipe/run';
import type { RecipeStep } from './recipe/types';
import { isSupported } from './spec-kind';

export { newProject } from './project-format/new-project';
export { validateProjectSpec } from './project-format/validate-spec';
export type { Preparation } from './recipe/legacy';

/** The current Studio project envelope. */
export type StudioProject = StudioProjectV2;

/** The maximum serialized project size in bytes. */
export const MAX_PROJECT_BYTES = 20_000_000;

/**
 * Serializes a Studio project as JSON.
 * @throws ImportRefusedError when the serialized project exceeds the project size limit.
 * @throws TypeError when a project value cannot be serialized as JSON.
 */
export function serializeProject(project: StudioProject): string {
  const text = JSON.stringify({ ...project, writtenBy: APP_VERSION });
  if (new Blob([text]).size > MAX_PROJECT_BYTES)
    throw new ImportRefusedError(
      'This project exceeds 20 MB. Reduce the source data before saving.',
    );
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
 * Applies a recipe and updates the visualization's rows and field metadata.
 * @throws ProjectFormatError when the recipe uses unavailable or incompatible fields, changes an
 * authored transform pipeline, or creates overlapping observations.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function prepareProject(project: StudioProject, recipe: RecipeStep[]): StudioProject {
  return { ...project, recipe, spec: prepareSpec(project, recipe) };
}
/**
 * Recovers a Studio project from its envelope or a legacy plain spec.
 * @throws SyntaxError when the text contains invalid JSON.
 * @throws NewerProjectError when the envelope was saved in a newer format.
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
  if (!envelope || value.version !== 2) return project;
  return { ...project, spec: checkedPreparedSpec(project, project.recipe) };
}

/**
 * Updates the visualization and its chart type while retaining the source and recipe.
 * @throws ProjectFormatError when the spec is unsupported or has malformed annotation lists.
 */
export function updateSpec(project: StudioProject, spec: VizSpec): StudioProject {
  if (!isSupported(spec)) throw new ProjectFormatError('Choose a chart, map, or table.');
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
    spec: withAnnotationIds(spec),
    chartType: deriveChartType(spec),
    sourceColumns,
    sourceFields,
    sourceKey,
  };
}

/** A replaced column, `to` in the project, and the new data's column `from` that feeds it. */
type ResolvedColumn = readonly [to: string, from: string];

/**
 * The project's column metadata after a replace: each mapped column keeps its own `hidden` flag,
 * `importedAs` and other keys, and takes the new data's reading format unless it is in `kept`,
 * where it keeps its current format (or none). Entries for columns the replace does not map are
 * kept as they were.
 */
function replacedColumns(
  current: StudioProject['columns'],
  readings: Record<string, ColumnMeta>,
  resolved: readonly ResolvedColumn[],
  kept: ReadonlyMap<string, KeptReading>,
): Record<string, ColumnMeta> {
  const replaced = resolved.map(([to, from]): [string, ColumnMeta] => {
    const { format: _previous, ...rest } = { ...readings[from], ...current?.[to] };
    const format = kept.has(to) ? current?.[to]?.format : readings[from]?.format;
    return [to, format ? { ...rest, format } : rest];
  });
  return { ...current, ...Object.fromEntries(replaced) };
}

/**
 * A source field after a replace: the new type, and `representation: 'percent'` set or removed
 * to follow the new reading format. Without `meta` (the import says nothing of formats) the
 * field keeps its representation.
 */
function replacedField(
  current: FieldMetadata | undefined,
  type: FieldType,
  meta: ColumnMeta | undefined,
): FieldMetadata {
  const field = { ...current, type };
  if (!meta) return field;
  if (isPercentFormat(meta.format)) return { ...field, representation: 'percent' };
  const { representation, ...rest } = field;
  return representation === 'percent' ? rest : field;
}

/** A current number or date reading that every new value read under, with the values it gave. */
interface KeptReading {
  format: Exclude<ColumnFormat, { type: 'text' }>;
  values: (number | string | null)[];
}

/**
 * The current reading of column `to`, when it is a number or date reading and every value of the
 * new column `from`, written as its own reading writes it, reads under it; null otherwise. A text
 * reading is never kept, since every value reads as text.
 */
function keptReading(
  project: StudioProject,
  imported: ImportedData,
  [to, from]: ResolvedColumn,
): KeptReading | null {
  const type = fieldType(project.source, to, project.sourceFields);
  const format = columnFormat(type, project.columns?.[to]?.format);
  if (format.type === 'text') return null;
  const incoming = imported.columns?.[from]?.format ?? columnFormat(imported.fields[from]);
  const values = imported.rows.map((row) => readValue(cellText(row[from], incoming), format));
  return values.every((value): value is number | string | null => value !== undefined)
    ? { format, values }
    : null;
}

/**
 * The new data's column for current column `field`: the same heading, else the heading it was
 * first imported as (`columns[field].importedAs`) when no other current column has that name,
 * else '' for none.
 */
function matchingHeading(
  project: StudioProject,
  imported: ImportedData,
  field: string,
  expected: readonly string[],
): string {
  if (field in imported.fields) return field;
  const importedAs = project.columns?.[field]?.importedAs;
  return importedAs !== undefined && importedAs in imported.fields && !expected.includes(importedAs)
    ? importedAs
    : '';
}

/**
 * Pairs every current column (without the row identity) with the new data's column that feeds it:
 * the author's `mapping`, else {@link matchingHeading}.
 * @throws ProjectFormatError when a column has no match or two columns share one.
 */
function resolvedColumns(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): ResolvedColumn[] {
  const expected = [...new Set(project.source.flatMap(Object.keys))].filter(
    (key) => project.sourceFields?.[key]?.role !== 'identity',
  );
  const resolved = expected.map(
    (field): ResolvedColumn => [
      field,
      mapping[field] ?? matchingHeading(project, imported, field, expected),
    ],
  );
  const missing = resolved.filter(([, from]) => !from || !(from in imported.fields));
  if (missing.length)
    throw new ProjectFormatError(
      `Map the replacement fields: ${missing.map(([field]) => field).join(', ')}.`,
    );
  if (new Set(resolved.map(([, from]) => from)).size !== resolved.length)
    throw new ProjectFormatError('Map each existing field to a different replacement column.');
  return resolved;
}

/**
 * Refuses a replaced chart whose quantitative x or y axis no longer reads numbers.
 * @throws ProjectFormatError naming the axis field.
 */
function checkNumericAxes(next: StudioProject, sourceFields: Record<string, FieldMetadata>): void {
  if ('type' in next.spec) return;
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
      throw new ProjectFormatError(
        `The ${channel.field} axis needs numeric data. Correct the replacement column before importing.`,
      );
  }
}

/**
 * The source fields after a replace: the identity `key`, then each replaced column with its kept
 * reading's type and its current metadata, or the new data's type through {@link replacedField}.
 */
function replacedSourceFields(
  project: StudioProject,
  imported: ImportedData,
  resolved: readonly ResolvedColumn[],
  kept: ReadonlyMap<string, KeptReading>,
  key: string,
): Record<string, FieldMetadata> {
  return Object.fromEntries([
    [key, { type: 'text', role: 'identity' }],
    ...resolved.map(([to, from]) => {
      const current = project.sourceFields?.[to];
      const reading = kept.get(to);
      return [
        to,
        reading
          ? { ...current, type: reading.format.type }
          : replacedField(current, imported.fields[from], imported.columns?.[from]),
      ];
    }),
  ]);
}

/**
 * Replaces source values while retaining the document and explicit preparation. A column whose
 * current number or date reading reads every new value keeps that reading (Decisions, "Replace
 * keeps the column's reading"); any other column takes the new data's reading.
 * @throws ProjectFormatError when a mapping is incomplete or reuses a replacement column, an axis loses numeric
 * data, or the preparation cannot be applied to the new source.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function replaceSource(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): StudioProject {
  const resolved = resolvedColumns(project, imported, mapping);
  const kept = new Map(
    resolved.flatMap((column) => {
      const reading = keptReading(project, imported, column);
      return reading ? [[column[0], reading] as const] : [];
    }),
  );
  const key =
    project.sourceKey ??
    Object.keys(project.sourceFields ?? {}).find(
      (field) => project.sourceFields?.[field]?.role === 'identity',
    ) ??
    imported.key;
  const source = imported.rows.map((row, index) =>
    Object.fromEntries([
      [key, row[imported.key]],
      ...resolved.map(([to, from]) => {
        const reading = kept.get(to);
        return [to, reading ? reading.values[index] : row[from]];
      }),
    ]),
  );
  const sourceFields = replacedSourceFields(project, imported, resolved, kept, key);
  const replaced: StudioProject = {
    ...project,
    source,
    sourceFields,
    sourceKey: key,
    ...(imported.columns && {
      columns: replacedColumns(project.columns, imported.columns, resolved, kept),
    }),
  };
  const next = prepareProject(replaced, project.recipe);
  checkNumericAxes(next, sourceFields);
  return next;
}
