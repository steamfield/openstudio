/** Operations that edit source rows and Data preparation. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { type FieldType, type ImportedData, sameJson } from '../document';
import { ProjectFormatError } from '../errors';
import { type Preparation, prepareProject, type StudioProject } from '../project';
import { checkColumnMeta } from '../project-format/column-meta';
import { isPlainObject } from '../project-format/fields';
import type { ColumnMeta } from '../project-format/types';
import type { ColumnFormat } from '../reading/types';
import { PERIOD_UNITS } from '../recipe/summarize';
import { retainedCredit } from '../replace-source';
import type { ReplacementInput } from '../replacement-review';
import { chartOf } from '../spec-kind';
import { AXES, AXIS_NAMES } from './axes';
import {
  type ColumnTypeChange,
  columnTypeEdit,
  columnTypeLabel,
  readColumnTypeChange,
} from './column-type';
import {
  type DataPreparation,
  filterLabel,
  preparationLabel,
  prepareData,
  setFilter,
  setSummary,
  summaryLabel,
} from './data-recipe';
import {
  callInput,
  defineOperation,
  type FieldPath,
  nameOf,
  readBoolean,
  readColumnNames,
  readObject,
  readOneOf,
  readOptional,
  readRows,
  readString,
} from './define';
import { defineImportOpenData, replacedData } from './import-open-data';
import {
  type AnyOperationDef,
  type NoticedProject,
  OperationInputError,
  OperationRefusedError,
} from './types';

const FIELD_TYPES = ['text', 'number', 'date'] as const;
const SUMMARY_OPS = ['sum', 'mean', 'min', 'max', 'count'] as const;

function readSourceFields(input: unknown, field: FieldPath): StudioProject['sourceFields'] {
  const fields = readObject(input, field);
  const { spec, errors } = validateSpec({ type: 'table', data: [{}], columns: [], fields });
  if (spec?.type === 'table') return spec.fields;
  throw new OperationInputError(
    `“sourceFields” contains invalid metadata. ${errors.map(({ message }) => message).join(' ')}`,
  );
}

function readSourceEdit(input: unknown) {
  return {
    source: readRows(input, 'source'),
    sourceFields: readOptional(input, 'sourceFields', readSourceFields),
  };
}

/**
 * How each imported column was read, checked as a saved project's `columns` would be.
 * @throws {OperationInputError} Naming `field` when an entry is not valid column metadata.
 */
function readColumnReadings(input: unknown, field: FieldPath): Record<string, ColumnMeta> {
  const readings = readObject(input, field);
  try {
    checkColumnMeta(readings);
  } catch (cause) {
    if (!(cause instanceof ProjectFormatError)) throw cause;
    throw new OperationInputError(`“imported.columns” is invalid. ${cause.message}`, { cause });
  }
  return readings;
}

function readChoices(input: unknown, field: FieldPath): string[] {
  const names = readColumnNames(input, field);
  if (names.some((name) => !name.trim()) || new Set(names).size !== names.length)
    throw new OperationInputError(`“${nameOf(field)}” must contain unique, nonempty column names.`);
  return names;
}

function readReplacement(input: unknown): ReplacementInput {
  readObject(input, 'imported');
  const types = readObject(input, ['imported', 'fields']);
  const requested = readObject(input, 'mapping');
  const replacement: ImportedData = {
    rows: readRows(input, ['imported', 'rows']),
    key: readString(input, ['imported', 'key']),
    fields: Object.fromEntries(
      Object.keys(types).map((key) => [
        key,
        readOneOf(input, ['imported', 'fields', key], FIELD_TYPES),
      ]),
    ),
  };
  const columns = readOptional(input, ['imported', 'columns'], readColumnReadings);
  if (columns) replacement.columns = columns;
  return {
    imported: replacement,
    keepExtra: readOptional(input, 'keepExtra', readChoices),
    renameMapped: readOptional(input, 'renameMapped', readChoices),
    mapping: Object.fromEntries(
      Object.keys(requested).map((column) => [column, readString(input, ['mapping', column])]),
    ),
  };
}

/** The input value as text without invoking an object's string conversion. */
function periodValue(value: unknown): string {
  return value !== null && (typeof value === 'object' || typeof value === 'string')
    ? JSON.stringify(value)
    : String(value);
}

/** Builds a period refusal with the missing value or the received value and its requirements. */
function periodError(path: string, value: unknown, requirement: string): OperationInputError {
  const message =
    value === undefined
      ? `“${path}” is missing. It ${requirement}.`
      : `“${path}” ${requirement}; received ${periodValue(value)}.`;
  return new OperationInputError(message);
}

/**
 * Reads the optional calendar grouping with paths and values in refusal messages.
 * @throws OperationInputError when the period has unknown keys, a non-grouping field or an unsupported unit.
 */
function readPeriod(value: unknown, at: readonly string[], groupby: string[]) {
  const path = nameOf(at);
  if (!isPlainObject(value)) throw periodError(path, value, 'must be an object');
  const extra = Object.keys(value).find((key) => key !== 'field' && key !== 'unit');
  if (extra !== undefined) throw periodError(`${path}.${extra}`, value[extra], 'is not supported');
  if (typeof value.field !== 'string' || !groupby.includes(value.field))
    throw periodError(
      `${path}.field`,
      value.field,
      `must be one of the groupby fields (${groupby.join(', ')})`,
    );
  const unit = PERIOD_UNITS.find((unit) => unit === value.unit);
  if (!unit)
    throw periodError(`${path}.unit`, value.unit, `must be one of ${PERIOD_UNITS.join(', ')}`);
  return { field: value.field, unit };
}

/**
 * Reads the summary at a path, or the input itself for an empty path.
 * @throws OperationInputError when a summary field or period is invalid.
 */
function readSummary(
  input: unknown,
  at: readonly string[] = [],
): NonNullable<Preparation['summary']> {
  const value = readObject(input, at);
  const summary: NonNullable<Preparation['summary']> = {
    groupby: readColumnNames(input, [...at, 'groupby']),
    field: readString(input, [...at, 'field']),
    op: readOneOf(input, [...at, 'op'], SUMMARY_OPS),
  };
  if (value.period !== undefined)
    summary.period = readPeriod(value.period, [...at, 'period'], summary.groupby);
  return summary;
}

/** The filter at `at` in the input, whose column is named by `columnField`. */
function readFilter(input: unknown, columnField: 'column' | 'field', at: readonly string[] = []) {
  readObject(input, at);
  return {
    field: readString(input, [...at, columnField]),
    value: readString(input, [...at, 'value']),
  };
}

function readPreparation(input: unknown): DataPreparation {
  readObject(input, []);
  if (readOptional(input, 'restore', readBoolean)) return { restore: true };
  return {
    filter: readOptional(input, 'filter', () => readFilter(input, 'field', ['filter'])),
    summary: readOptional(input, 'summary', () => readSummary(input, ['summary'])),
  };
}

/**
 * Replays the recipe after editing the source.
 * @throws {OperationRefusedError} When the edited source would fail project validation.
 * @throws {Error} When the recipe or chart no longer fits the source.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
function editSource(
  project: StudioProject,
  { source, sourceFields }: ReturnType<typeof readSourceEdit>,
): StudioProject {
  const checked = validateSpec({
    type: 'table',
    data: source.length ? source : [{}],
    fields: sourceFields,
    columns: project.sourceColumns ?? [],
  });
  if (!checked.valid)
    throw new OperationRefusedError(checked.errors.map(({ message }) => message).join('\n'));
  return prepareProject({ ...project, source, sourceFields }, project.recipe);
}

/**
 * Reads a column as a type in a format, re-reading every value from its written text, and sets
 * or drops the percent representation to follow the format. No format means today's strict one.
 * @throws {OperationRefusedError} When the column is missing or is an identity field.
 * @throws {CellReadError} When a value does not read and `unreadable` is `refuse`.
 * @throws {Error} When the recipe or chart no longer fits.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
function setColumnType(
  project: StudioProject,
  change: ColumnTypeChange,
): StudioProject | NoticedProject {
  const { column } = change;
  if (
    project.sourceFields?.[column]?.role === 'identity' ||
    !project.source.some((row) => Object.hasOwn(row, column))
  ) {
    throw new OperationRefusedError(`“${column}” is not an editable source column.`);
  }
  const { columns, sourceColumns, spec, ...edit } = columnTypeEdit(project, change);
  const edited = editSource(
    {
      ...project,
      ...(columns && { columns }),
      ...(sourceColumns && { sourceColumns }),
      ...(spec && { spec }),
    },
    edit,
  );
  const chart = chartOf(edited.spec);
  if (!chart) return edited;
  const messages: string[] = [];
  for (const axis of AXES) {
    const channel = chart.encoding[axis];
    if (channel?.field !== column) continue;
    const type =
      channel.type === 'temporal' ? 'date' : channel.type === 'quantitative' ? 'number' : 'text';
    if (type === change.type) continue;
    const as = type === 'text' ? 'categories' : `${type}s`;
    messages.push(`The ${AXIS_NAMES[axis]} will still show ${column} as ${as}.`);
  }
  return messages.length ? { project: edited, notice: messages.join(' ') } : edited;
}

/** Every operation in this area, in the order the registry lists them. */
export const dataOperations = [
  defineImportOpenData(readReplacement),
  defineOperation({
    name: 'data.editSource',
    callInput: callInput<{ source: DataRow[]; sourceFields?: StudioProject['sourceFields'] }>(),
    parse: readSourceEdit,
    label: () => 'Edit the data',
    run: (project, edit) => {
      const edited = editSource(project, edit);
      if (sameJson(edit.source, project.source)) return edited;
      const { dataOrigin: _origin, ...withoutQuery } = edited;
      return withoutQuery;
    },
  }),
  defineOperation({
    name: 'data.setColumnType',
    callInput: callInput<{
      column: string;
      type: FieldType;
      format?: ColumnFormat;
      unreadable?: ColumnTypeChange['unreadable'];
    }>(),
    parse: readColumnTypeChange,
    label: columnTypeLabel,
    run: setColumnType,
  }),
  defineOperation({
    name: 'data.setFilter',
    callInput: callInput<{ column: string; value: string }>(),
    parse: (input) => readFilter(input, 'column'),
    label: filterLabel,
    run: setFilter,
  }),
  defineOperation({
    name: 'data.clearFilter',
    callInput: callInput<Record<string, never>>(),
    parse: (input) => readObject(input, []),
    label: () => filterLabel(),
    run: (project, _input, context) => setFilter(project, undefined, context),
  }),
  defineOperation({
    name: 'data.setSummary',
    callInput: callInput<NonNullable<Preparation['summary']>>(),
    parse: (input) => readSummary(input),
    label: summaryLabel,
    run: setSummary,
  }),
  defineOperation({
    name: 'data.clearSummary',
    callInput: callInput<Record<string, never>>(),
    parse: (input) => readObject(input, []),
    label: () => summaryLabel(),
    run: (project, _input, context) => setSummary(project, undefined, context),
  }),
  defineOperation({
    name: 'data.setPreparation',
    callInput: callInput<DataPreparation>(),
    parse: readPreparation,
    label: preparationLabel,
    run: prepareData,
  }),
  defineOperation({
    name: 'data.replaceData',
    callInput: callInput<ReplacementInput>(),
    parse: readReplacement,
    label: () => 'Replace data',
    run: (project, { imported, mapping, ...choices }) => {
      const { project: replaced, notice } = replacedData(project, imported, mapping, choices);
      const message = [notice, retainedCredit(project)].filter(Boolean).join(' ');
      return message ? { project: replaced, notice: message } : replaced;
    },
  }),
] as const satisfies readonly AnyOperationDef[];
