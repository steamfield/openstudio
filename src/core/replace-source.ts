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
import { type BrokenStep, brokenSteps } from './recipe/broken';
import { chartColumns } from './shipped-data';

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

/** The current columns a replace feeds from the new data, and those the new data lacks. */
interface ResolvedColumns {
  resolved: ResolvedColumn[];
  missing: string[];
}

/**
 * Pairs every current column (without the row identity) with the new data's column that feeds it:
 * the author's `mapping`, else {@link matchingHeading}. A column with no match is missing; only
 * one the chart reads refuses the replace, since the chart cannot draw without it.
 * @throws ProjectFormatError when a column the chart reads has no match, or two columns share one.
 */
function resolvedColumns(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): ResolvedColumns {
  const expected = [...new Set(project.source.flatMap(Object.keys))].filter(
    (key) => project.sourceFields?.[key]?.role !== 'identity',
  );
  const paired = expected.map(
    (field): ResolvedColumn => [
      field,
      mapping[field] ?? matchingHeading(project, imported, field, expected),
    ],
  );
  const found = ([, from]: ResolvedColumn) => from !== '' && from in imported.fields;
  const missing = paired.filter((column) => !found(column)).map(([field]) => field);
  const charted = new Set(chartColumns(project.spec));
  const needed = missing.filter((field) => charted.has(field));
  if (needed.length)
    throw new ProjectFormatError(`Map the replacement fields: ${needed.join(', ')}.`);
  const resolved = paired.filter(found);
  if (new Set(resolved.map(([, from]) => from)).size !== resolved.length)
    throw new ProjectFormatError('Map each existing field to a different replacement column.');
  return { resolved, missing };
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

/** A replaced project and, when the replace dropped or broke something, the sentence saying so. */
export interface ReplacedSource {
  project: StudioProject;
  notice?: string;
}

/**
 * Replaces source values while retaining the document and explicit preparation. A column whose
 * current number or date reading reads every new value keeps that reading (Decisions, "Replace
 * keeps the column's reading"); any other column takes the new data's reading. A column the new
 * data lacks refuses the replace when the chart reads it; otherwise it leaves the source (its
 * `columns` entry stays), and any recipe step that read it is broken, so the chart keeps its
 * last good rows.
 * @throws ProjectFormatError when a column the chart reads is unmapped, a mapping reuses a
 * replacement column, an axis loses numeric data, or the preparation cannot be applied.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function replaceSource(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): StudioProject {
  return replacedSource(project, imported, mapping).project;
}

/**
 * {@link replaceSource}, with the notice for what the new data lacked: "Note was not in the new
 * data and was removed." for a column nothing read, and for one only recipe steps read "The new
 * data has no Region column. 1 recipe step is broken: remap or remove it."
 * @throws ProjectFormatError and TypeError as {@link replaceSource} does.
 */
export function replacedSource(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): ReplacedSource {
  const { resolved, missing } = resolvedColumns(project, imported, mapping);
  const next = replacedProject(project, imported, resolved, missing);
  const notice = replaceNotice(next, missing);
  return notice ? { project: next, notice } : { project: next };
}

/**
 * The project with the new data in place of the current columns `resolved` names; the `missing`
 * columns leave the source, its fields and a table's columns.
 * @throws ProjectFormatError and TypeError as {@link replaceSource} does.
 */
function replacedProject(
  project: StudioProject,
  imported: ImportedData,
  resolved: readonly ResolvedColumn[],
  missing: readonly string[],
): StudioProject {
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
    ...(project.sourceColumns && {
      sourceColumns: project.sourceColumns.filter((column) => !missing.includes(column.key)),
    }),
    ...(imported.columns && {
      columns: replacedColumns(project.columns, imported.columns, resolved, kept),
    }),
  };
  const next = { ...replaced, spec: prepareSpec(replaced, replaced.recipe) };
  checkNumericAxes(next, sourceFields);
  return next;
}

/** "Note", "Note and Source", "Note, Source and Rate". */
function namesText(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Every column the `steps` miss, each once, in step order. */
function missedColumns(steps: readonly BrokenStep[]): string[] {
  return [...new Set(steps.flatMap(({ missing }) => missing))];
}

/** "The new data has no Region column. 1 recipe step is broken: remap or remove it." */
function brokenStepsSentence(steps: readonly BrokenStep[]): string | null {
  const columns = missedColumns(steps);
  if (!columns.length) return null;
  const lacking = `The new data has no ${namesText(columns)} ${columns.length === 1 ? 'column' : 'columns'}.`;
  return steps.length === 1
    ? `${lacking} 1 recipe step is broken: remap or remove it.`
    : `${lacking} ${steps.length} recipe steps are broken: remap or remove them.`;
}

/** RFC 05's "1 column in Columns is missing: Rate. Choose its values again in Chart type." */
function columnsStepSentence(steps: readonly BrokenStep[]): string | null {
  const columns = missedColumns(steps);
  if (!columns.length) return null;
  return columns.length === 1
    ? `1 column in Columns is missing: ${columns[0]}. Choose its values again in Chart type.`
    : `${columns.length} columns in Columns are missing: ${columns.join(', ')}. Choose their values again in Chart type.`;
}

/** "Note was not in the new data and was removed." */
function removedSentence(columns: readonly string[]): string | null {
  if (!columns.length) return null;
  const verb = columns.length === 1 ? 'was' : 'were';
  return `${namesText(columns)} ${verb} not in the new data and ${verb} removed.`;
}

/**
 * What a replace says about the columns it found `missing`: the recipe steps they broke (Data
 * steps, then Columns steps), then the columns nothing read, which were removed. Undefined when
 * nothing was missing.
 */
function replaceNotice(next: StudioProject, missing: readonly string[]): string | undefined {
  const broken = brokenSteps(next.source, next.recipe);
  const dataSteps = broken.filter(({ step }) => step.owner !== 'columns');
  const columnsSteps = broken.filter(({ step }) => step.owner === 'columns');
  const read = new Set(missedColumns(broken));
  const sentences = [
    brokenStepsSentence(dataSteps),
    columnsStepSentence(columnsSteps),
    removedSentence(missing.filter((column) => !read.has(column))),
  ].filter((sentence) => sentence !== null);
  return sentences.length ? sentences.join(' ') : undefined;
}
