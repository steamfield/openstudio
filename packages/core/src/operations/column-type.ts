/**
 * How `data.setColumnType` reads a column again: its input, the source and metadata after the
 * re-read, and its undo label. Every value is re-read from the text it is written as in the
 * column's current format, so a change of format never loses what the author typed.
 */

import { isDateFormat } from '../date-format';
import { type FieldType, fieldType } from '../document';
import { ProjectFormatError } from '../errors';
import type { StudioProject } from '../project';
import { checkColumnMeta } from '../project-format/column-meta';
import type { StoredTableColumn } from '../project-format/types';
import { cellText, columnFormat, readCell, readValue } from '../reading/cells';
import { isPercentFormat, numberText, PLAIN_NUMBER } from '../reading/numbers';
import type { ColumnFormat, NumberFormat } from '../reading/types';
import { tableOf } from '../spec-kind';
import { type FieldPath, readObject, readOneOf, readOptional, readString } from './define';
import { OperationInputError } from './types';

const FIELD_TYPES = ['text', 'number', 'date'] as const;
const UNREADABLE = ['refuse', 'empty'] as const;

/** A `data.setColumnType` input: the new type, its format if any, and what to do with values that do not read. */
export interface ColumnTypeChange {
  column: string;
  type: FieldType;
  /** Absent: today's strict reading (plain numbers, ISO dates, text). */
  format?: ColumnFormat;
  /** `refuse` (the default) refuses the change on the first value that does not read; `empty` stores null for it. */
  unreadable: 'refuse' | 'empty';
}

/**
 * The format at `field`, checked as a saved column's format would be and required to match `type`.
 * @throws {OperationInputError} Naming “format” when it is not a valid format of `type`.
 */
function readTypedFormat(input: unknown, field: FieldPath, type: FieldType): ColumnFormat {
  const meta = { format: readObject(input, field) };
  const message = `“format” must be a ${type} column format.`;
  try {
    checkColumnMeta({ format: meta });
  } catch (cause) {
    if (!(cause instanceof ProjectFormatError)) throw cause;
    throw new OperationInputError(message, { cause });
  }
  if (meta.format.type !== type) throw new OperationInputError(message);
  return meta.format as ColumnFormat;
}

/**
 * Parses a `data.setColumnType` input.
 * @throws {OperationInputError} Naming the field that does not parse.
 */
export function readColumnTypeChange(input: unknown): ColumnTypeChange {
  const type = readOneOf(input, 'type', FIELD_TYPES);
  const format = readOptional(input, 'format', (value, field) =>
    readTypedFormat(value, field, type),
  );
  const unreadable =
    readOptional(input, 'unreadable', (value, field) => readOneOf(value, field, UNREADABLE)) ??
    'refuse';
  return { column: readString(input, 'column'), type, ...(format && { format }), unreadable };
}

/**
 * Each row's value of the column read again: its text as written in the current format, read in
 * the new one. With `empty`, a value that does not read becomes null and is counted.
 * @throws {CellReadError} With the cell sentence for the first value that does not read, with `refuse`.
 */
function rereadColumn(project: StudioProject, change: ColumnTypeChange) {
  const { column, type, format, unreadable } = change;
  const { source, sourceFields } = project;
  const stored = project.columns?.[column]?.format;
  const current = columnFormat(fieldType(source, column, sourceFields), stored);
  const next = format ?? columnFormat(type);
  let emptied = 0;
  const values = source.map((row) => {
    const text = cellText(row[column], current);
    const value = readValue(text, next);
    if (value === null && text !== '' && unreadable === 'empty') emptied += 1;
    if (value !== undefined) return value;
    if (unreadable === 'refuse') return readCell(text, next, column);
    emptied += 1;
    return null;
  });
  return { values, emptied };
}

/** `columns` with `column`'s stored format set to `format`, or dropped when there is none. */
function withColumnFormat(
  columns: StudioProject['columns'],
  column: string,
  format: ColumnFormat | undefined,
): StudioProject['columns'] {
  const entry = columns?.[column];
  if (!format && !entry) return columns;
  const { format: _previous, ...kept } = entry ?? {};
  return { ...columns, [column]: format ? { ...kept, format } : kept };
}

/** `column` without the temporal type and date format a date field gave it. */
function withoutDateSettings(column: StoredTableColumn): StoredTableColumn {
  const { type, format, ...rest } = column;
  return {
    ...rest,
    ...(type !== undefined && type !== 'temporal' && { type }),
    ...(format !== undefined && !isDateFormat(format) && { format }),
  };
}

/** `columns` with the date type and format of `field`'s columns cleared. */
function withoutFieldDates<T extends { key: string }>(columns: readonly T[], field: string): T[] {
  return columns.map((column) => {
    if (column.key !== field) return column;
    const { key, ...stored } = column;
    return { key, ...withoutDateSettings(stored) } as T;
  });
}

/**
 * The table columns `project` keeps for `field`, with their date type and format cleared: shown
 * in `sourceColumns`, or in the table spec's own columns when the project keeps no
 * `sourceColumns` (prepare then reads those), and hidden in `columns[field].tableColumn`. Each is
 * left as it is, not rebuilt, when the project keeps none.
 */
function withoutDateColumns(project: StudioProject, field: string) {
  const hidden = project.columns?.[field]?.tableColumn;
  const table = project.sourceColumns ? undefined : tableOf(project.spec);
  return {
    sourceColumns: project.sourceColumns && withoutFieldDates(project.sourceColumns, field),
    spec: table && { ...table, columns: withoutFieldDates(table.columns, field) },
    columns:
      project.columns && hidden
        ? {
            ...project.columns,
            [field]: { ...project.columns[field], tableColumn: withoutDateSettings(hidden) },
          }
        : project.columns,
  };
}

/**
 * The source, field metadata and column metadata after the change: the re-read values, the new
 * type with `representation: 'percent'` set or dropped to follow the format, and the format stored.
 * A field that stops being a date also loses the date type and format of its table columns.
 * @throws {CellReadError} When a value does not read and `unreadable` is `refuse`.
 */
export function columnTypeEdit(project: StudioProject, change: ColumnTypeChange) {
  const { column, type, format } = change;
  const { source, sourceFields } = project;
  const { values } = rereadColumn(project, change);
  const field = { ...sourceFields?.[column], type };
  const { representation, ...withoutPercent } = field;
  const kept = representation === 'percent' ? withoutPercent : field;
  const { sourceColumns, spec, columns } =
    type === 'date'
      ? { sourceColumns: project.sourceColumns, spec: undefined, columns: project.columns }
      : withoutDateColumns(project, column);
  return {
    sourceColumns,
    spec,
    source: source.map((row, i) => ({ ...row, [column]: values[i] })),
    sourceFields: {
      ...sourceFields,
      [column]: isPercentFormat(format) ? { ...field, representation: 'percent' as const } : kept,
    },
    columns: withColumnFormat(columns, column, format),
  };
}

/** How `format` writes values, such as "1.234,5" or "DD/MM/YYYY"; null for text and today's strict formats. */
function formatExample(format: ColumnFormat): string | null {
  if (format.type === 'text') return null;
  if (format.type === 'date') return format.date === 'ISO' ? null : format.date;
  const plain = Object.entries(PLAIN_NUMBER).every(
    ([key, value]) => format.number[key as keyof NumberFormat] === value,
  );
  return plain ? null : numberText(1234.5, format.number);
}

/**
 * The undo label: "Read Rate as number", "Read Rate as number, as 1.234,5" for a format other
 * than today's strict one, and " and leave 1 value empty" when `empty` emptied any.
 * @throws {CellReadError} When a value does not read and `unreadable` is `refuse`; the operation
 * has already been refused by then, so a label is never asked for such a change.
 */
export function columnTypeLabel(change: ColumnTypeChange, project: StudioProject): string {
  const { column, type, format } = change;
  const example = format && formatExample(format);
  const { emptied } = rereadColumn(project, change);
  const left = emptied ? ` and leave ${emptied} ${emptied === 1 ? 'value' : 'values'} empty` : '';
  return `Read ${column} as ${type}${example ? `, as ${example}` : ''}${left}`;
}
