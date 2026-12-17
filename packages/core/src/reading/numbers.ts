/**
 * Reads numbers as a column writes them, and writes them back the same way.
 * Covers decimal points and commas, thousands separators, currency before or after,
 * percent, parenthesized and Unicode-minus negatives, and plain exponents. The
 * reading never depends on the browser's locale.
 */

import type { ColumnFormat, NumberFormat } from './types';

/** The format of plain numbers: a decimal point, no grouping, nothing around the digits. */
export const PLAIN_NUMBER: Readonly<NumberFormat> = Object.freeze({
  decimal: '.',
  group: '',
  prefix: '',
  suffix: '',
  parensNegative: false,
});

/**
 * Whether `format` reads numbers written with a percent sign after them, so the column holds
 * percents stored 0 to 100. Text, date and missing formats are not percent.
 * @throws Never.
 */
export function isPercentFormat(format: ColumnFormat | undefined): boolean {
  return format?.type === 'number' && format.number.suffix.trim() === '%';
}

type Separators = Pick<NumberFormat, 'decimal' | 'group'>;

/** Decimal and group pairs in the order they win a tie: `1.234` is a decimal, `1,234` a grouping. */
const SEPARATOR_CANDIDATES: readonly Separators[] = [
  { decimal: '.', group: '' },
  { decimal: '.', group: ',' },
  { decimal: ',', group: '' },
  { decimal: ',', group: '.' },
  { decimal: '.', group: ' ' },
  { decimal: ',', group: ' ' },
  { decimal: '.', group: "'" },
  { decimal: ',', group: "'" },
];

const CURRENCY = String.raw`(?:\$|€|£|¥|₹|USD|EUR|GBP|JPY|CHF|CAD|AUD)`;
const CURRENCY_UNIT = new RegExp(`^${CURRENCY}$`);

/** Whether the whole unit is a currency symbol or code recognized by the number reader. */
export function isCurrency(unit: string): boolean {
  return CURRENCY_UNIT.test(unit);
}

const SPACE_CHARS = '[ \\u00a0\\u202f]';
/** A currency before the number, with the space after it kept as written. */
const PREFIX_AFFIX = new RegExp(`^${CURRENCY}[ \\u00a0]?`);
/** A currency or percent sign after the number, with the space before it kept as written. */
const SUFFIX_AFFIX = new RegExp(`(?:${SPACE_CHARS}?(?:${CURRENCY}|%))$`);
const SIGN = /^[-−+]/;
const MINUS_SIGNS = '-−';

/** The regex source for a digit run whose groups, if any, are three digits from the decimal point. */
function integerSource(group: NumberFormat['group']): string {
  const ungrouped = '0|[1-9]\\d*';
  if (group === '') return ungrouped;
  const separator = group === ' ' ? SPACE_CHARS : `\\${group}`;
  return `[1-9]\\d{0,2}(?:${separator}\\d{3})+|${ungrouped}`;
}

const bodyPatterns = new Map<string, RegExp>();

/** The pattern for an unsigned number body, built once per separator pair. */
function bodyPattern(format: NumberFormat, allowExponent: boolean): RegExp {
  const key = `${format.decimal}|${format.group}|${allowExponent}`;
  const cached = bodyPatterns.get(key);
  if (cached) return cached;
  const fraction = `(?:\\${format.decimal}\\d+)?`;
  const exponent = allowExponent ? '(?:e[+-]?\\d+)?' : '';
  const pattern = new RegExp(`^(${integerSource(format.group)})${fraction}${exponent}$`, 'i');
  bodyPatterns.set(key, pattern);
  return pattern;
}

function isPlain(format: NumberFormat): boolean {
  return (
    format.decimal === '.' &&
    format.group === '' &&
    format.prefix === '' &&
    format.suffix === '' &&
    !format.parensNegative
  );
}

/** The value of an unsigned body that already matched its format's pattern. */
function bodyValue(body: string, format: NumberFormat): number {
  const groupless =
    format.group === ''
      ? body
      : body.replace(/[   ',.]/g, (character) => (character === format.decimal ? '.' : ''));
  return Number(format.decimal === '.' ? groupless : groupless.replace(',', '.'));
}

/** A leading sign, if one is there, and the text after it. */
function takeSign(text: string): { negative: boolean; signed: boolean; rest: string } {
  if (!SIGN.test(text)) return { negative: false, signed: false, rest: text };
  return { negative: MINUS_SIGNS.includes(text[0]), signed: true, rest: text.slice(1) };
}

/** `text` without its parentheses when the format reads them as a negative; null when it has none. */
function unwrapParens(text: string, format: NumberFormat): string | null {
  if (!format.parensNegative || !text.startsWith('(') || !text.endsWith(')')) return null;
  return text.slice(1, -1);
}

/** The text with the format's prefix and suffix removed and the sign found around the prefix. */
function stripAffixes(
  text: string,
  format: NumberFormat,
): { negative: boolean; signed: boolean; body: string } | null {
  const outer = takeSign(text);
  if (!outer.rest.startsWith(format.prefix)) return null;
  const afterPrefix = outer.rest.slice(format.prefix.length);
  const inner =
    outer.signed || !format.prefix
      ? { negative: false, signed: false, rest: afterPrefix }
      : takeSign(afterPrefix);
  if (!inner.rest.endsWith(format.suffix)) return null;
  const body = inner.rest.slice(0, inner.rest.length - format.suffix.length);
  return { negative: outer.negative || inner.negative, signed: outer.signed || inner.signed, body };
}

/**
 * The number `text` writes in `format`, or null when it does not read. Percent values stay
 * 0 to 100. Empty text and placeholders are the caller's to handle.
 * @throws Never: text that does not read gives null.
 */
export function readNumber(text: string, format: NumberFormat): number | null {
  const unwrapped = unwrapParens(text, format);
  const stripped = stripAffixes(unwrapped ?? text, format);
  if (!stripped || (unwrapped !== null && stripped.signed)) return null;
  if (!bodyPattern(format, isPlain(format)).test(stripped.body)) return null;
  const value = bodyValue(stripped.body, format);
  if (!Number.isFinite(value)) return null;
  return stripped.negative || unwrapped !== null ? -value : value;
}

/** The prefix, suffix and parentheses `text` is written with, as candidate format parts. */
function affixesOf(text: string): Pick<NumberFormat, 'prefix' | 'suffix' | 'parensNegative'> {
  const parensNegative = text.startsWith('(') && text.endsWith(')');
  const inner = parensNegative ? text.slice(1, -1) : text;
  const afterSign = SIGN.test(inner) ? inner.slice(1) : inner;
  const prefix = PREFIX_AFFIX.exec(afterSign)?.[0] ?? '';
  const suffix = SUFFIX_AFFIX.exec(afterSign)?.[0] ?? '';
  return { prefix, suffix, parensNegative };
}

/** Every candidate format under which `text` reads, most preferred first. */
function formatsReading(text: string): NumberFormat[] {
  const { prefix, suffix, parensNegative } = affixesOf(text);
  const parenChoices = parensNegative ? [true] : [false, true];
  return parenChoices.flatMap((parens) =>
    SEPARATOR_CANDIDATES.map((separators) => ({
      ...separators,
      prefix,
      suffix,
      parensNegative: parens,
    })).filter((format) => readNumber(text, format) !== null),
  );
}

/**
 * The number format most of `values` read under, with how many read; null when none read.
 * Values are trimmed and non-empty; placeholders never reach this function.
 * @throws Never: a value that does not read is counted out, not refused.
 */
export function detectNumberFormat(
  values: readonly string[],
): { format: NumberFormat; matched: number } | null {
  const tallies = new Map<string, { format: NumberFormat; matched: number }>();
  for (const value of values) {
    for (const format of formatsReading(value)) {
      const key = JSON.stringify(format);
      const tally = tallies.get(key) ?? { format, matched: 0 };
      tally.matched += 1;
      tallies.set(key, tally);
    }
  }
  // Map order is first-seen order and `max` keeps the earlier entry on a tie, so ties go to
  // the value that came first and, within one value, to the more preferred format.
  let best: { format: NumberFormat; matched: number } | null = null;
  for (const tally of tallies.values()) if (!best || tally.matched > best.matched) best = tally;
  return best;
}

/** `digits` with `group` between every three digits counted from the right. */
function groupDigits(digits: string, group: NumberFormat['group']): string {
  if (group === '') return digits;
  return digits.replace(/\B(?=(\d{3})+$)/g, group);
}

/**
 * The text the grid shows and edits for `value` in `format`.
 * @throws Never.
 */
export function numberText(value: number, format: NumberFormat): string {
  const [integer, fraction] = String(Math.abs(value)).split('.');
  const isExponent = integer.includes('e') || fraction?.includes('e');
  const grouped = isExponent ? integer : groupDigits(integer, format.group);
  const body = fraction === undefined ? grouped : `${grouped}${format.decimal}${fraction}`;
  const written = `${format.prefix}${body}${format.suffix}`;
  if (value >= 0) return written;
  return format.parensNegative ? `(${written})` : `-${written}`;
}
