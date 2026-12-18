/**
 * Checks a project's per-column metadata (`columns`) when the project is parsed: each entry's
 * reading format, hidden flag, imported heading and hidden table column. Unknown keys are left
 * alone. Also checks the header-row and swap state (`sourceReading`).
 */

import { ProjectFormatError } from '../errors';
import type { ColumnFormat, DatePattern, NumberFormat } from '../reading/types';
import { isPlainObject } from './fields';
import type { ColumnMeta, SourceReading } from './types';

const DECIMAL_MARKS: readonly unknown[] = ['.', ','] satisfies NumberFormat['decimal'][];
const GROUP_SEPARATORS: readonly unknown[] = [
  '',
  ',',
  '.',
  ' ',
  "'",
] satisfies NumberFormat['group'][];

/** Every date pattern, keyed so the compiler flags a pattern added to the type but not here. */
const DATE_PATTERNS: Record<DatePattern, true> = {
  YYYY: true,
  'YYYY-MM': true,
  'MM/YYYY': true,
  'MMM YYYY': true,
  'MMMM YYYY': true,
  'YYYY Qq': true,
  'Qq YYYY': true,
  'YYYY-Qq': true,
  ISO: true,
  'DD/MM/YYYY': true,
  'MM/DD/YYYY': true,
  'DD.MM.YYYY': true,
  'D MMM YYYY': true,
  'MMM D, YYYY': true,
};

function isNumberFormat(value: unknown): value is NumberFormat {
  return (
    isPlainObject(value) &&
    DECIMAL_MARKS.includes(value.decimal) &&
    GROUP_SEPARATORS.includes(value.group) &&
    typeof value.prefix === 'string' &&
    typeof value.suffix === 'string' &&
    typeof value.parensNegative === 'boolean'
  );
}

function isColumnFormat(value: unknown): value is ColumnFormat {
  if (!isPlainObject(value)) return false;
  if (value.type === 'text') return true;
  if (value.type === 'number') return isNumberFormat(value.number);
  return (
    value.type === 'date' &&
    typeof value.date === 'string' &&
    Object.hasOwn(DATE_PATTERNS, value.date)
  );
}

/** Keep the same refusal for shown and source columns before validating a saved spec.
 * @throws ProjectFormatError when an authored flag isn't a boolean.
 */
export function checkColumnTotals(columns?: readonly unknown[]): void {
  for (const column of columns ?? [])
    if (isPlainObject(column) && column.total !== undefined && typeof column.total !== 'boolean')
      throw new ProjectFormatError(
        typeof column.key === 'string'
          ? `The total setting for “${column.key}” must be true or false.`
          : 'A column’s total setting must be true or false.',
      );
}

/** The same flag rules apply to the settings of a hidden table column. */
function isStoredTableColumn(value: unknown): boolean {
  return (
    isPlainObject(value) &&
    !('key' in value) &&
    (value.total === undefined || typeof value.total === 'boolean') &&
    (value.label === undefined || typeof value.label === 'string')
  );
}

function isColumnMeta(value: unknown): value is ColumnMeta {
  return (
    isPlainObject(value) &&
    (value.format === undefined || isColumnFormat(value.format)) &&
    (value.hidden === undefined || typeof value.hidden === 'boolean') &&
    (value.importedAs === undefined || typeof value.importedAs === 'string') &&
    (value.tableColumn === undefined || isStoredTableColumn(value.tableColumn))
  );
}

/**
 * Checks that `value`, a project's `columns` field, maps column names to valid entries: an
 * optional `format` that is a known column format, an optional boolean `hidden`, an optional
 * text `importedAs` and an optional `tableColumn` (a plain object with no `key` and a text `label` if it has one). Unknown keys inside an entry, and
 * entries for columns not in the source, are kept.
 * @throws {ProjectFormatError} When `value` is not an object: "The project's "columns" field must
 * be an object." When an entry is invalid: "The column metadata for “Rate” is invalid."
 */
export function checkColumnMeta(value: unknown): asserts value is Record<string, ColumnMeta> {
  if (!isPlainObject(value))
    throw new ProjectFormatError(`The project's "columns" field must be an object.`);
  for (const [column, entry] of Object.entries(value)) {
    if (!isColumnMeta(entry))
      throw new ProjectFormatError(`The column metadata for “${column}” is invalid.`);
  }
}

/**
 * Checks that `value`, a project's `sourceReading` field, says whether the first row is the
 * header and whether rows and columns are swapped, as two booleans.
 * @throws {ProjectFormatError} "The source reading settings are invalid." otherwise.
 */
export function checkSourceReading(value: unknown): asserts value is SourceReading {
  if (
    !isPlainObject(value) ||
    typeof value.headerRow !== 'boolean' ||
    typeof value.transposed !== 'boolean'
  )
    throw new ProjectFormatError('The source reading settings are invalid.');
}
