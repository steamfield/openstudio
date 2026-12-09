/**
 * The data checks about the table's shape and the map's values: enough columns, a value column,
 * a value column read as text, and a diverging midpoint outside the values. Also the cell and count
 * readings every check module shares.
 */
import { detectNumberFormat } from '../../reading/numbers';
import type { Check, MapDataIssue } from '../data-checks';
import { cut } from '../wording';

/** How much of an example cell a sentence quotes. */
const EXAMPLE_LENGTH = 20;

/** Why a table cannot make a map: it needs a place column and a value column. */
export const TOO_FEW_COLUMNS = 'A map needs a column of places and a column of values.';

/** Why a table with columns but no rows cannot make a map. */
export const NO_ROWS = 'This table has no rows. A map needs a row for each place and its value.';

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

/**
 * `too-few-columns`: a map needs a place column and a value column, and a row for each place. A
 * table with columns but no rows gets the no-rows sentence, which `choroplethBehavior` also throws.
 */
export const tooFewColumns: Check = ({ columns, input }) => {
  if (columns.length < 2) return tooFewColumnsIssue(TOO_FEW_COLUMNS);
  return input.rows.length === 0 ? tooFewColumnsIssue(NO_ROWS) : undefined;
};

function tooFewColumnsIssue(message: string): MapDataIssue {
  return {
    code: 'too-few-columns',
    severity: 'blocks',
    message,
    columns: [],
    fixes: [{ kind: 'go-to-data' }],
  };
}

/**
 * The cell a sentence shows as evidence for a text column: the first that does not read as a
 * number, since that is what keeps the column text, else the first filled one.
 */
function exampleCell(cells: readonly unknown[]): string {
  const example = cells.find((cell) => !readsAsNumber(cell)) ?? cells[0];
  return cut(
    typeof example === 'string' ? example.trim() : JSON.stringify(example),
    EXAMPLE_LENGTH,
  );
}

/**
 * `value-is-text`: the chosen measure is text, but most of its cells read as numbers. A choropleth
 * colors by its measure and a symbol map sizes by it, so the sentence names that channel.
 */
export const valueIsText: Check = ({ geography, input }) => {
  const { measure } = input;
  if (!geography || measure === undefined || input.fields[measure] !== 'text') return undefined;
  const cells = input.rows.map((row) => row[measure]).filter(isFilled);
  if (!isMost(cells.filter(readsAsNumber).length, cells.length)) return undefined;
  const channel = input.kind === 'symbolMap' ? 'size' : 'color';
  return {
    code: 'value-is-text',
    severity: 'blocks',
    message: `${measure} is read as text, with cells like “${exampleCell(cells)}”. Read it as a number to ${channel} by it.`,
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

/**
 * `midpoint-outside-data`: the diverging midpoint is above or below every value. The sentence
 * prints the midpoint and the range as numbers, never rounded, so they read as the author typed.
 */
export const midpointOutsideData: Check = ({ geography, input }) => {
  const { measure, midpoint } = input;
  if (!geography || measure === undefined || midpoint === undefined) return undefined;
  const values = input.rows.flatMap((row) => numberIn(row[measure]) ?? []);
  if (values.length === 0) return undefined;
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const side = midpoint > highest ? 'above' : midpoint < lowest ? 'below' : undefined;
  if (side === undefined) return undefined;
  return {
    code: 'midpoint-outside-data',
    severity: 'warns',
    message: `The midpoint ${midpoint} is ${side} every ${measure} value (${lowest} to ${highest}). Use the median, or a midpoint in that range.`,
    columns: [measure],
    fixes: [{ kind: 'use-median', column: measure }],
  };
};
