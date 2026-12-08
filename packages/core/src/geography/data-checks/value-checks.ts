/**
 * The data checks about the table's shape and the map's values: enough columns, a value column,
 * a value column read as text, and a diverging midpoint outside the values. Also the cell and count
 * readings every check module shares.
 */
import { detectNumberFormat } from '../../reading/numbers';
import type { Check } from '../data-checks';

/** True when more than half of `total` is `part`, the RFC's "most" and "more than half". */
export const isMost = (part: number, total: number) => part * 2 > total;

/** The finite number a cell holds, or undefined for text, empty and anything else. */
export function numberIn(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** True when a cell holds something: not null, undefined or blank text. */
const isFilled = (value: unknown) =>
  typeof value === 'string' ? value.trim() !== '' : value !== null && value !== undefined;

/** True when a cell reads as a number in some written form, such as "4.2%" or "1,204". */
function readsAsNumber(value: unknown): boolean {
  if (numberIn(value) !== undefined) return true;
  return typeof value === 'string' && detectNumberFormat([value.trim()]) !== null;
}

/** `too-few-columns`: a map needs a place column and a value column. */
export const tooFewColumns: Check = ({ columns }) =>
  columns.length >= 2
    ? undefined
    : {
        code: 'too-few-columns',
        severity: 'blocks',
        message: 'A map needs a column of places and a column of values.',
        columns: [],
        fixes: [{ kind: 'go-to-data' }],
      };

/** `value-is-text`: the chosen measure is text, but most of its cells read as numbers. */
export const valueIsText: Check = ({ geography, input }) => {
  const { measure } = input;
  if (!geography || measure === undefined || input.fields[measure] !== 'text') return undefined;
  const cells = input.rows.map((row) => row[measure]).filter(isFilled);
  if (!isMost(cells.filter(readsAsNumber).length, cells.length)) return undefined;
  return {
    code: 'value-is-text',
    severity: 'blocks',
    message: `${measure} is read as text. Read it as a number to color by it.`,
    columns: [measure],
    fixes: [{ kind: 'go-to-data', column: measure }],
  };
};

/** `no-value-column`: a choropleth has no number or text column besides its places. */
export const noValueColumn: Check = ({ input, columns, placeColumns }) => {
  if (input.kind !== 'choropleth' || columns.length < 2) return undefined;
  const valueColumns = columns.filter(
    (column) => input.fields[column] !== 'date' && !placeColumns.includes(column),
  );
  // Before the place column is known, one number or text column is the places themselves.
  const needed = placeColumns.length > 0 ? 1 : 2;
  if (valueColumns.length >= needed) return undefined;
  return {
    code: 'no-value-column',
    severity: 'blocks',
    message: 'Add a column of values to color the map by.',
    columns: [],
    fixes: [{ kind: 'go-to-data' }],
  };
};

/** `midpoint-outside-data`: the diverging midpoint is above or below every value. */
export const midpointOutsideData: Check = ({ geography, input }) => {
  const { measure, midpoint } = input;
  if (!geography || measure === undefined || midpoint === undefined) return undefined;
  const values = input.rows.flatMap((row) => numberIn(row[measure]) ?? []);
  if (values.length === 0) return undefined;
  const side =
    midpoint > Math.max(...values) ? 'above' : midpoint < Math.min(...values) ? 'below' : undefined;
  if (side === undefined) return undefined;
  return {
    code: 'midpoint-outside-data',
    severity: 'warns',
    message: `${midpoint.toFixed(1)} is ${side} every value.`,
    columns: [measure],
    fixes: [{ kind: 'use-median', column: measure }],
  };
};
