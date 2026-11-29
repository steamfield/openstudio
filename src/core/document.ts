/** Delimited data imports, field types, import limits, and JSON row values. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { csvParseRows, tsvParseRows } from 'd3-dsv';
import { ImportRefusedError, ProjectFormatError } from './errors';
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

function importDelimiter(text: string): ',' | '\t' {
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') index++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (char === '\t') return '\t';
      if (char === '\n' || char === '\r') break;
    }
  }
  return ',';
}

/** d3-dsv deliberately tolerates malformed quotes, which can silently lose data. */
function validateDelimitedQuotes(text: string, delimiter: string): void {
  let quoted = false;
  let fieldStart = true;
  let closedQuote = false;
  const invalid = () => {
    throw new ProjectFormatError(
      'Check quoted values: close every quote, escape quotes as "", and separate columns with delimiters.',
    );
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') index++;
        else {
          quoted = false;
          closedQuote = true;
        }
      }
    } else if (char === delimiter || char === '\n' || char === '\r') {
      fieldStart = true;
      closedQuote = false;
    } else if (char === '"' && fieldStart) {
      quoted = true;
      fieldStart = false;
    } else {
      if (char === '"' || closedQuote) invalid();
      fieldStart = false;
    }
  }
  if (quoted) invalid();
}

/**
 * Reads CSV or TSV into rows with inferred field types and generated identities.
 * @throws {ProjectFormatError} When the input is malformed or has an unusable cell.
 * @throws {ImportRefusedError} When headings are unusable or an import limit is exceeded.
 */
export function importDelimited(
  text: string,
  id: () => string = () => crypto.randomUUID(),
): ImportedData {
  checkImportSize(text);
  const source = text.replace(/^\uFEFF/, '');
  const delimiter = importDelimiter(source);
  validateDelimitedQuotes(source, delimiter);
  const rows = (delimiter === '\t' ? tsvParseRows : csvParseRows)(source);
  const headers = rows.shift()?.map((value) => value.trim());
  if (
    !headers?.length ||
    headers.some((value) => !value) ||
    new Set(headers).size !== headers.length
  )
    throw new ImportRefusedError('Give every column a unique, nonempty heading.');
  const unsafe = new Set(['__proto__', 'constructor', 'prototype']);
  if (headers.some((header) => unsafe.has(header)))
    throw new ImportRefusedError('Rename the reserved column heading before importing.');
  const populated = rows.filter((row) => row.some((value) => value !== ''));
  if (!populated.length)
    throw new ProjectFormatError('Add at least one data row below the headings.');
  if (populated.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  if (populated.some((row) => row.length !== headers.length))
    throw new ProjectFormatError(
      'Every row must have the same number of columns as the headings. Check delimiters and quoted values.',
    );
  const expandedHeaders =
    populated.length * headers.reduce((sum, header) => sum + JSON.stringify(header).length + 3, 0);
  if (expandedHeaders + text.length > 5 * MAX_IMPORT_BYTES)
    throw new ImportRefusedError(
      'Column headings repeated across these rows exceed the document limit. Shorten headings or reduce the data.',
    );
  const fields = Object.fromEntries(
    headers.map((header, index) => [header, inferField(populated.map((row) => row[index]))]),
  );
  let key = '_rowId';
  while (headers.includes(key)) key = `_${key}`;
  const imported = {
    key,
    fields,
    rows: populated.map((row) =>
      Object.fromEntries([
        [key, id()],
        ...headers.map((header, index) => [header, coerceField(row[index], fields[header])]),
      ]),
    ),
  };
  checkImportSize(JSON.stringify(imported.rows));
  return imported;
}
