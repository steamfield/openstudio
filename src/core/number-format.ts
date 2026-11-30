/** Converts between authored number formats and the format builder's fields. */

/** Fields the number format builder can express, or an authored custom format. @throws Never. */
export type NumberFormatFields =
  | { decimals: number; thousands: boolean; percent: boolean }
  | { custom: string };

/** Reads a d3 format as builder fields, or `{ custom }` when the builder cannot express it. @throws {Error} Until implemented. */
export function parseNumberFormat(_format: string): NumberFormatFields {
  throw new Error('not implemented');
}

/** Writes builder fields back as a d3 format; `{ custom }` returns its string. @throws {Error} Until implemented. */
export function numberFormatOf(_fields: NumberFormatFields): string {
  throw new Error('not implemented');
}

/** Whether OpenChart can format numbers with the authored format. @throws {Error} Until implemented. */
export function isNumberFormat(_format: string): boolean {
  throw new Error('not implemented');
}
