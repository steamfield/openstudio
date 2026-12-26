/** The number format a new table gives a column of fractions, so its cells line up. Pure. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { fieldType } from '../document';
import { decimalsIn, numberFormatOf } from '../number-format';

/** More decimals than this are harder to compare down a column than they are worth. */
const MAX_STARTING_DECIMALS = 2;

/** The parts of a table that say what a column holds. */
export type TableRows = Pick<TableSpec, 'data' | 'fields' | 'rowKey'>;

/** Whether the column names its rows rather than measuring something. */
function identifiesRows({ fields, rowKey }: TableRows, column: string): boolean {
  return column === rowKey || fields?.[column]?.role === 'identity';
}

/** Whether some value other than zero would be shown as zero at `decimals`. */
function hidesValue(numbers: readonly number[], decimals: number): boolean {
  return numbers.some((value) => value !== 0 && Number(value.toFixed(decimals)) === 0);
}

/**
 * One format for a number column with fractions: as many decimals as its longest value, at most
 * two, with thousands separators. Undefined for a column of whole numbers, one that is not
 * numbers, one that identifies rows, and one whose smallest value would round to zero; those keep
 * the automatic format. Only finite numbers count, so numbers held as text are ignored.
 */
export function startingDecimals(table: TableRows, column: string): string | undefined {
  if (identifiesRows(table, column)) return undefined;
  if (fieldType(table.data, column, table.fields) !== 'number') return undefined;
  const numbers = table.data
    .map((row) => row[column])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const decimals = Math.min(MAX_STARTING_DECIMALS, decimalsIn(numbers));
  if (decimals === 0 || hidesValue(numbers, decimals)) return undefined;
  return numberFormatOf({ decimals, thousands: true, percent: false });
}
