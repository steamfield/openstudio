/** Replaces a project's source values with newly imported data while keeping its recipe, columns and chart. */

import type { FieldMetadata } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { keepHighlights } from './chart-types/carry-over';
import { lostHighlights } from './chart-types/switch-notice';
import { type FieldType, fieldType, type ImportedData } from './document';
import { ProjectFormatError } from './errors';
import { RESERVED_HEADINGS } from './import/table';
import { writtenColumns } from './last-good-rows';
import { prepareSpec } from './prepare-spec';
import type { ColumnMeta, StudioProjectV2 } from './project-format/types';
import { cellText, columnFormat, readValue } from './reading/cells';
import { isPercentFormat } from './reading/numbers';
import type { ColumnFormat } from './reading/types';
import { brokenSteps, stepColumns } from './recipe/broken';
import { transformWrites } from './recipe/transforms';
import { renameColumn } from './rename-column';
import { replaceNotice } from './replace-notice';
import type { ReplacementInput } from './replacement-review';
import { rowIdentities } from './row-identities';
import { chartColumns } from './shipped-data';
import { chartOf } from './spec-kind';
import { hasTotalSettings } from './table/total-selection';

type StudioProject = StudioProjectV2;

/**
 * Name a linked OpenData credit only while the chart still shows the imported name.
 * @throws Never.
 */
export function retainedCredit(project: StudioProject): string | undefined {
  const origin = project.dataOrigin;
  const source = project.spec.chrome?.source;
  if (!origin || !source || typeof source === 'string' || !source.text?.trim()) return;
  if (origin.originalCredit ? source.text !== origin.originalCredit : source.href !== origin.url)
    return;
  return `The previous query was removed. The source still says “${source.text}”. Edit Source name in Visualize under Annotate.`;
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
  if (Object.hasOwn(imported.fields, field)) return field;
  const importedAs = project.columns?.[field]?.importedAs;
  return importedAs !== undefined &&
    Object.hasOwn(imported.fields, importedAs) &&
    !expected.includes(importedAs)
    ? importedAs
    : '';
}

/** Whether `field` identifies rows rather than holding values, so no replacement can feed it. */
function isIdentity(project: StudioProject, field: string): boolean {
  return (
    field === project.sourceKey ||
    project.sourceFields?.[field]?.role === 'identity' ||
    project.spec.fields?.[field]?.role === 'identity'
  );
}

/** The project's current source fields a replacement feeds, without the row identity. */
function currentFields(project: StudioProject): string[] {
  return [...new Set(project.source.flatMap(Object.keys))].filter(
    (field) => !isIdentity(project, field),
  );
}

/**
 * Test the headings alone. Adding one field must let its reader see it after any earlier
 * stack or summary. A summary can write its measure back under the same name it reads.
 */
function repairTargets(project: StudioProject): string[] {
  const { source, recipe } = project;
  if (!recipe.length) return [];
  const headings = Object.fromEntries(
    [...new Set(source.flatMap(Object.keys))].map((key) => [key, null]),
  );
  const broken = brokenSteps([headings], recipe);
  if (!broken.length) return [];
  const generated = new Set(
    writtenColumns(
      [headings],
      recipe.filter((step) => step.kind !== 'summarize' || step.op === 'count'),
    ),
  );
  const missing = new Set(broken.flatMap((step) => step.missing));
  return [...missing].filter((field) => {
    if (
      Object.hasOwn(headings, field) ||
      RESERVED_HEADINGS.has(field) ||
      isIdentity(project, field) ||
      generated.has(field)
    )
      return false;
    const supplied = brokenSteps([{ ...headings, [field]: null }], recipe);
    return !supplied.some((step) => step.missing.includes(field) || step.taken.includes(field));
  });
}

/**
 * The fields a replacement may feed, in order: the current source fields without the row
 * identity, then the missing recipe inputs it can restore (see {@link repairTargets}). The
 * import dialog offers one choice per field and the replace accepts a mapping only for these.
 * @throws Never.
 */
export function replacementTargets(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
) {
  const expected = currentFields(project);
  const mapped = (field: string) => (Object.hasOwn(mapping, field) ? mapping[field] : undefined);
  const paired = expected.map(
    (field): ResolvedColumn => [
      field,
      mapped(field) ?? matchingHeading(project, imported, field, expected),
    ],
  );
  const claimed = new Set(paired.map(([, column]) => column));
  const repairs = repairTargets(project).map(
    (field): ResolvedColumn => [
      field,
      mapped(field) ?? (Object.hasOwn(imported.fields, field) && !claimed.has(field) ? field : ''),
    ],
  );
  return { paired, repairs };
}

/**
 * The current columns a replace feeds from the new data, those the new data lacks, and the
 * missing recipe inputs it restores.
 */
interface ResolvedColumns {
  resolved: ResolvedColumn[];
  missing: string[];
  restored: string[];
}

/**
 * Pairs every current column (without the row identity) with the new data's column that feeds it:
 * the author's `mapping`, else {@link matchingHeading}. A column with no match is missing; only
 * one the chart reads refuses the replace, since the chart cannot draw without it. A missing
 * recipe input is restored by its `mapping` entry, else by a new column of the same name that no
 * mapping already uses; unmatched, it stays absent and its step stays broken. Mapping entries for
 * any other name are ignored.
 * @throws ProjectFormatError when a column the chart reads has no match, or two columns share one.
 */
function resolvedColumns(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): ResolvedColumns {
  const { paired, repairs } = replacementTargets(project, imported, mapping);
  const found = ([, from]: ResolvedColumn) => from !== '' && Object.hasOwn(imported.fields, from);
  const missing = paired.filter((column) => !found(column)).map(([field]) => field);
  const charted = new Set(chartColumns(project.spec));
  const needed = missing.filter((field) => charted.has(field));
  if (needed.length)
    throw new ProjectFormatError(`Map the replacement fields: ${needed.join(', ')}.`);
  const repaired = repairs.filter(found);
  const resolved = [...paired.filter(found), ...repaired];
  if (new Set(resolved.map(([, from]) => from)).size !== resolved.length)
    throw new ProjectFormatError('Map each existing field to a different replacement column.');
  return { resolved, missing, restored: repaired.map(([field]) => field) };
}

/** Optional additions and rebindings applied inside the same replacement edit. */
export type ReplacementChoices = Pick<ReplacementInput, 'keepExtra' | 'renameMapped'>;

/**
 * Check all new headings against the original project, before a drop or rename can free
 * another column's name. In particular, reviving an old publication choice by name could
 * send an extra column to readers. Only a repair mapping may supply a missing recipe read.
 */
function checkedChoices(
  project: StudioProject,
  imported: ImportedData,
  resolved: readonly ResolvedColumn[],
  { keepExtra = [], renameMapped = [] }: ReplacementChoices,
) {
  const extras: ResolvedColumn[] = [];
  const renames: ResolvedColumn[] = [];
  if (!keepExtra.length && !renameMapped.length) return { extras, renames };

  const { spec, published, recipe } = project;
  const identities = rowIdentities(project);
  const taken = new Set([
    ...currentFields(project),
    ...recipe.flatMap(stepColumns),
    ...writtenColumns(project.source, recipe),
    ...('type' in spec
      ? []
      : (spec.transform ?? []).flatMap(transformWrites).map(({ name }) => name)),
    ...chartColumns(spec),
    ...(project.sourceColumns ?? []).map(({ key }) => key),
    ...(project.geography?.match?.columns ?? []),
    ...(published && published.columns !== 'chart' ? published.columns : []),
    ...(published?.getTheData ?? []),
  ]);
  function checkHeading(name: string) {
    if (
      !name.trim() ||
      RESERVED_HEADINGS.has(name) ||
      name === imported.key ||
      identities.has(name)
    )
      throw new ProjectFormatError(`“${name}” is reserved. Choose another heading.`);
    if (taken.has(name))
      throw new ProjectFormatError(
        `“${name}” is already used in this project. Choose another heading.`,
      );
    taken.add(name);
  }

  const mapped = new Map(resolved);
  const claimed = new Set(mapped.values());
  for (const name of keepExtra) {
    if (!Object.hasOwn(imported.fields, name) || claimed.has(name))
      throw new ProjectFormatError(`“${name}” must be an unused column in the replacement data.`);
    checkHeading(name);
    extras.push([name, name]);
  }
  // Extras may reclaim a dropped field's own metadata. A rename must never overwrite it.
  for (const name of Object.keys(project.columns ?? {})) taken.add(name);
  for (const name of renameMapped) {
    const heading = mapped.get(name);
    if (!heading || heading === name)
      throw new ProjectFormatError(
        `Map “${name}” to a different replacement heading before renaming it.`,
      );
    checkHeading(heading);
    renames.push([name, heading]);
  }
  return { extras, renames };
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
 * last good rows. `keepExtra` retains unused incoming columns in Data and `renameMapped` gives
 * selected target columns their incoming headings throughout the project.
 * @throws ProjectFormatError when a heading conflicts, a chart input is unmapped, a mapping reuses a
 * replacement column, an axis loses numeric data, or the preparation cannot be applied.
 * @throws TypeError when a cell cannot be converted to text or chart data cannot be serialized.
 */
export function replaceSource(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
  choices: ReplacementChoices = {},
): StudioProject {
  return replacedSource(project, imported, mapping, choices).project;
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
  choices: ReplacementChoices = {},
): ReplacedSource {
  const { resolved, missing, restored } = resolvedColumns(project, imported, mapping);
  const { extras, renames } = checkedChoices(project, imported, resolved, choices);
  // Only restored fields return to a table's display list. Extras join the source alone.
  let next = replacedProject(project, imported, [...resolved, ...extras], missing, restored);
  const chart = chartOf(next.spec);
  if (chart && !brokenSteps(next.source, next.recipe).length)
    next = { ...next, spec: keepHighlights(chart) };
  const highlight = lostHighlights(chartOf(project.spec), chartOf(next.spec));
  for (const [from, to] of renames) next = renameColumn(next, from, to);
  const notice = [
    replaceNotice(next, missing),
    highlight,
    project.sourceReading &&
      'The new data uses the first row as headings and the original row order.',
  ]
    .filter(Boolean)
    .join(' ');
  return notice ? { project: next, notice } : { project: next };
}

/**
 * The project with the new data in place of the current columns `resolved` names; the `missing`
 * columns leave the source, its fields and a table's columns, and the `restored` recipe inputs
 * join the end of a table's columns.
 * @throws ProjectFormatError and TypeError as {@link replaceSource} does.
 */
function replacedProject(
  project: StudioProject,
  imported: ImportedData,
  resolved: readonly ResolvedColumn[],
  missing: readonly string[],
  restored: readonly string[],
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
  const explicit = hasTotalSettings(project);
  const columns = imported.columns
    ? replacedColumns(project.columns, imported.columns, resolved, kept)
    : { ...project.columns };
  // A later extra may reuse a dropped heading. It is not the selected measure.
  if (explicit) {
    for (const key of missing) {
      const meta = columns[key];
      if (meta?.tableColumn)
        columns[key] = { ...meta, tableColumn: { ...meta.tableColumn, total: false } };
    }
  }
  const { sourceReading: _reading, ...design } = project;
  const replaced: StudioProject = {
    ...design,
    source,
    sourceFields,
    sourceKey: key,
    ...(project.sourceColumns && {
      sourceColumns: [
        ...project.sourceColumns.filter((column) => !missing.includes(column.key)),
        ...restored
          .filter((key) => !project.sourceColumns?.some((column) => column.key === key))
          .map((key) => ({ key, ...(explicit && { total: false }) })),
      ],
    }),
    ...((imported.columns || project.columns) && { columns }),
  };
  const next = { ...replaced, spec: prepareSpec(replaced, replaced.recipe) };
  checkNumericAxes(next, sourceFields);
  return next;
}
