/** Delimited data imports, field types, import limits, and JSON row values. The reading itself lives in `import/` and `reading/`. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { ImportRefusedError, ProjectFormatError } from './errors';
import { delimitedCells } from './import/delimited';
import { tableFromCells } from './import/table';
import { isPlainObject } from './project-format/fields';
import type { ColumnMeta } from './project-format/types';

/** The types a source field can use. */
export type FieldType = 'text' | 'number' | 'date';
/** One cell as an import source hands it over: text from delimited data, typed values from Excel. */
export type Cell = string | number | boolean | Date | null;
/**
 * Imported rows, their field types, the generated identity field, and how each column was read.
 * `columns` is optional so existing callers still type-check.
 */
export interface ImportedData {
  /** The data rows, each with the identity field `key`. */
  rows: DataRow[];
  /** The type of every imported column, by heading. */
  fields: Record<string, FieldType>;
  /** The generated identity field: `_rowId`, or more underscores when a heading takes it. */
  key: string;
  /** Each column's reading format and imported heading, by heading. */
  columns?: Record<string, ColumnMeta>;
}

/** The size limit on imported text in bytes. */
export const MAX_IMPORT_BYTES = 5_000_000;
/** The row limit on imported data. */
export const MAX_IMPORT_ROWS = 20_000;

function sortedObjectKeys(_key: string, value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, value[key]]),
  );
}

/**
 * Compares rows as JSON values, preserving array order and ignoring object key order.
 * @throws {TypeError} When a row value cannot be serialized as JSON.
 */
export function sameRows(left: DataRow[], right: DataRow[]): boolean {
  return (
    left.length === right.length &&
    JSON.stringify(left, sortedObjectKeys) === JSON.stringify(right, sortedObjectKeys)
  );
}

/**
 * Applies the same limit to files, pasted text, JSON, and recovered drafts.
 * @throws {ImportRefusedError} When the source exceeds the import size limit.
 */
export function checkImportSize(text: string): void {
  if (new Blob([text]).size > MAX_IMPORT_BYTES)
    throw new ImportRefusedError('Choose a document smaller than 5 MB.');
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value))
    return false;
  const day = value.slice(0, 10);
  const midnight = new Date(`${day}T00:00:00Z`);
  return (
    Number.isFinite(Date.parse(value)) &&
    Number.isFinite(midnight.getTime()) &&
    midnight.toISOString().slice(0, 10) === day
  );
}

/** Field types are document metadata, never transient inspector state. */
export function fieldType(
  data: DataRow[],
  field: string,
  fields?: Record<string, FieldMetadata>,
): FieldType {
  return fields?.[field]?.type ?? inferField(data.map((row) => row[field]));
}

/** Only strict, unambiguous numbers/dates are inferred. Leading-zero IDs stay text. */
export function inferField(values: unknown[]): FieldType {
  const present = values.filter((value) => value !== '' && value != null).map(String);
  if (
    present.length &&
    present.every(
      (value) =>
        /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value)),
    )
  )
    return 'number';
  if (present.length && present.every(validDate)) return 'date';
  return 'text';
}

/**
 * Converts a source value to its field type, with empty values represented as null.
 * @throws {ProjectFormatError} When the value is invalid for the field type.
 */
export function coerceField(value: unknown, type: FieldType): unknown {
  if (value === '' || value == null) return null;
  if (type === 'text') return String(value);
  if (type === 'number') {
    const source = String(value).trim();
    const number =
      source && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(source)
        ? Number(source)
        : Number.NaN;
    if (!Number.isFinite(number))
      throw new ProjectFormatError(
        `“${String(value)}” is not a number. Correct the value or choose Text.`,
      );
    return number;
  }
  if (!validDate(String(value)))
    throw new ProjectFormatError(
      `“${String(value)}” is not a valid ISO date. Use YYYY-MM-DD or a timestamp with a time zone.`,
    );
  return new Date(String(value)).toISOString();
}

/**
 * Reads CSV, TSV or semicolon CSV into rows with each column read as meant, and generated
 * identities.
 * @throws {ProjectFormatError} When the input is malformed or has a ragged row.
 * @throws {ImportRefusedError} When the input is binary, headings are unusable, or an import
 * limit is exceeded.
 */
export function importDelimited(
  text: string,
  id: () => string = () => crypto.randomUUID(),
): ImportedData {
  checkImportSize(text);
  return tableFromCells(delimitedCells(text), id);
}
