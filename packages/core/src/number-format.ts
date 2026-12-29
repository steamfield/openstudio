/** Converts between authored number formats and the format builder's fields. */
import { resolveNumberFormatter } from '@opendata-ai/openchart-core';

// OpenChart accepts literal suffixes, so a repeated percent type needs its own rule.
const REPEATED_PERCENT = /^(?:.[<>=^]|[<>=^])?[+\-( ]?[$#]?0?\d*,?(?:\.\d+)?~?%%/;

/** Fields the number format builder can express, or an authored custom format. @throws Never. */
export type NumberFormatFields =
  { decimals: number; thousands: boolean; percent: boolean } | { custom: string };

/** Reads a d3 format as builder fields, or `{ custom }` when the builder cannot express it. @throws Never. */
export function parseNumberFormat(format: string): NumberFormatFields {
  const match = /^(,)?\.(\d+)([f%])$/.exec(format);
  if (!match) return { custom: format };
  return {
    decimals: Number(match[2]),
    thousands: match[1] !== undefined,
    percent: match[3] === '%',
  };
}

/** Writes builder fields back as a d3 format; `{ custom }` returns its string. @throws Never. */
export function numberFormatOf(fields: NumberFormatFields): string {
  if ('custom' in fields) return fields.custom;
  return `${fields.thousands ? ',' : ''}.${fields.decimals}${fields.percent ? '%' : 'f'}`;
}

/** Whether OpenChart can format numbers with the authored format. @throws Never. */
export function isNumberFormat(format: string): boolean {
  return resolveNumberFormatter(format) !== null && !REPEATED_PERCENT.test(format);
}

/** The largest finite fraction precision, capped at six places by default. @throws Never. */
export function decimalsIn(values: readonly number[], limit = 6): number {
  return values.reduce((precision, value) => {
    if (!Number.isFinite(value)) return precision;
    const [significand, exponent = '0'] = String(value).split('e');
    const fraction = significand.split('.')[1]?.length ?? 0;
    return Math.max(precision, Math.min(limit, Math.max(0, fraction - Number(exponent))));
  }, 0);
}
