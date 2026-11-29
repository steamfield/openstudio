/** Replaces a project's source values with newly imported data while keeping its recipe, columns and chart. */

import type { FieldMetadata } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { type FieldType, fieldType, type ImportedData } from './document';
import { ProjectFormatError } from './errors';
import { prepareSpec } from './prepare-spec';
import type { ColumnMeta, StudioProjectV2 } from './project-format/types';
import { cellText, columnFormat, readValue } from './reading/cells';
import { isPercentFormat } from './reading/numbers';
import type { ColumnFormat } from './reading/types';

type StudioProject = StudioProjectV2;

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
  const next = { ...replaced, spec: prepareSpec(replaced, replaced.recipe) };
  checkNumericAxes(next, sourceFields);
  return next;
}
