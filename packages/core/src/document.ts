/** Delimited data imports, field types, import limits, and JSON row values. The reading itself lives in `import/` and `reading/`. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from './errors';
import { delimitedCells } from './import/delimited';
import { checkImportSize } from './import/limits';
import { tableFromCells } from './import/table';
import type { FieldType, ImportedData } from './import/types';
import { isPlainObject } from './project-format/fields';

export { checkImportSize, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from './import/limits';
export type { Cell, FieldType, ImportedData } from './import/types';

function sortedObjectKeys(_key: string, value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, value[key]]),
  );
}

/**
 * Compares JSON values, preserving array order and ignoring object key order.
 * @throws {TypeError} When a value cannot be serialized as JSON.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a, sortedObjectKeys) === JSON.stringify(b, sortedObjectKeys);
}

/**
 * Compares rows as JSON values, preserving array order and ignoring object key order.
 * @throws {TypeError} When a row value cannot be serialized as JSON.
 */
export function sameRows(left: DataRow[], right: DataRow[]): boolean {
  return left.length === right.length && sameJson(left, right);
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
  const cells = values.filter((value) => value !== '' && value != null);
  // A plain JSON object cell is never a number or date, and String() throws on one whose toString
  // is not a function. Lists keep String()'s reading, so a list of one number still reads as a number.
  const plainObject = (value: unknown) =>
    typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
  if (cells.some(plainObject)) return 'text';
  const present = cells.map(String);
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
