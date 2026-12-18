/**
 * Read-only checks for a line the author declares annual. Nothing here infers a cadence:
 * the author asks for the annual check, and the check reports years missing between each
 * series' own first and last observations. Pure; never throws and never edits the spec.
 */
import type { DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { encodingRows } from './composition';
import { isPlainObject } from './project-format/fields';
import { readDate } from './reading/dates';
import type { SupportedSpec } from './spec-kind';

export interface AnnualCheck {
  /** One sentence about the outcome, safe to show and to send to an agent. */
  message: string;
  /** One sentence per series with missing years, in plotted order. */
  gaps: string[];
  /** A suggested reader note listing every gap; absent when the list is cut short or empty. */
  note?: string;
}

/** Series listed by name before the rest are counted. */
const MAX_SERIES = 12;
/** Missing ranges listed for one series before the rest are counted. */
const MAX_RANGES = 6;
/** Characters of a series name before it is shortened. */
const MAX_NAME = 60;
const MIN_YEAR = 1;
const MAX_YEAR = 9999;

const SPACING = {
  temporal: 'Horizontal spacing follows elapsed time.',
  ordinal: 'Horizontal categories are equally spaced.',
  nominal: 'Horizontal categories are equally spaced.',
  quantitative: 'Horizontal spacing follows numeric values.',
} as const;

const MESSAGES = {
  notLine: 'The annual check applies to line charts.',
  noAxis: 'The annual check needs a horizontal field and a value field.',
  withheld: 'The annual check is withheld because the chart uses a hidden or identity column.',
  unreadable: 'The annual check could not read the plotted rows.',
  notYears: 'The horizontal values are not all years, so the annual check does not apply.',
  irregular:
    'Dates fall on different days of the year, so the series are not annual and were not checked.',
  repeated: 'A series has more than one value in the same year, so the data was not checked.',
  tooFew: 'Each series needs values in at least two years to check for gaps.',
} as const;

/** How a line's horizontal axis spaces its observations, or undefined for anything else. */
export function lineSpacing(spec: unknown): string | undefined {
  const x = lineChannels(spec)?.x;
  const scale = x?.scale?.type;
  if (scale !== undefined) {
    if (scale === 'point' || scale === 'band' || scale === 'ordinal') return SPACING.ordinal;
    if (scale === 'time' || scale === 'utc') return SPACING.temporal;
    if (['linear', 'log', 'sqrt', 'symlog', 'pow'].includes(scale)) return SPACING.quantitative;
    return undefined;
  }
  const type = x?.type;
  return type && Object.hasOwn(SPACING, type) ? SPACING[type as keyof typeof SPACING] : undefined;
}

/**
 * Years missing inside each series of a line the author declared annual. `withheld` names
 * hidden and identity columns; a chart that plots or filters by one is refused without values.
 */
export function checkAnnual(
  spec: SupportedSpec,
  withheld: ReadonlySet<string> = new Set(),
): AnnualCheck {
  try {
    return annualCheck(spec, withheld);
  } catch {
    return { message: MESSAGES.unreadable, gaps: [] };
  }
}

interface LineChannels {
  x?: EncodingChannel;
  y?: EncodingChannel;
  key?: string;
  groups: string[];
  bindings: string[];
}

function lineChannels(spec: unknown): LineChannels | undefined {
  if (!isPlainObject(spec) || 'type' in spec) return undefined;
  const mark = (spec as { mark?: unknown }).mark;
  const kind = typeof mark === 'string' ? mark : isPlainObject(mark) ? mark.type : undefined;
  if (kind !== 'line' || !isPlainObject(spec.encoding)) return undefined;
  const { x, y, color, detail, strokeDash, facet, row, column } = spec.encoding;
  // OpenChart groups by categorical color, falling back to dash. Detail and
  // continuous color can carry private values without creating separate lines.
  const hue = fieldChannel(color);
  const series = (hue?.type === 'quantitative' ? undefined : hue) ?? fieldChannel(strokeDash);
  const fields = (channels: unknown[]) =>
    channels.flatMap((channel) => {
      const field = fieldChannel(channel)?.field;
      return field ? [field] : [];
    });
  return {
    x: fieldChannel(x),
    y: fieldChannel(y),
    key: fieldChannel(spec.encoding.key)?.field,
    groups: [...new Set(fields([facet, row, column, series]))],
    bindings: fields([color, detail, strokeDash, facet, row, column]),
  };
}

function fieldChannel(channel: unknown): EncodingChannel | undefined {
  return isPlainObject(channel) && typeof channel.field === 'string' && channel.field
    ? (channel as unknown as EncodingChannel)
    : undefined;
}

function annualCheck(spec: SupportedSpec, withheld: ReadonlySet<string>): AnnualCheck {
  const channels = lineChannels(spec);
  if (!channels) return { message: MESSAGES.notLine, gaps: [] };
  const { x, y, groups } = channels;
  if (!x || !y) return { message: MESSAGES.noAxis, gaps: [] };
  const hidden = new Set(withheld);
  if (channels.key) hidden.add(channels.key);
  for (const [name, meta] of Object.entries(isPlainObject(spec.fields) ? spec.fields : {}))
    if (isPlainObject(meta) && meta.role === 'identity') hidden.add(name);
  const transform: unknown = (spec as { transform?: unknown }).transform;
  if (transform !== undefined && !Array.isArray(transform))
    return { message: MESSAGES.unreadable, gaps: [] };
  if (
    [x.field, y.field, ...channels.bindings].some((field) => hidden.has(field)) ||
    (hidden.size > 0 && (transform ?? []).some((step) => mentions(step, hidden)))
  )
    return { message: MESSAGES.withheld, gaps: [] };
  if (y.type !== 'quantitative' || y.scale?.type === 'log')
    return {
      message: 'The annual check needs a numeric value axis without a logarithmic scale.',
      gaps: [],
    };
  if (!Array.isArray(spec.data)) return { message: MESSAGES.unreadable, gaps: [] };
  const rows = encodingRows(spec);
  if (!Array.isArray(rows)) return { message: MESSAGES.unreadable, gaps: [] };
  return seriesGaps(rows, x.field, y.field, groups);
}

/** Structured field names are exact. Expressions can reference a field inside a larger string. */
function mentions(value: unknown, fields: ReadonlySet<string>, key = ''): boolean {
  if (Array.isArray(value)) return value.some((item) => mentions(item, fields, key));
  if (isPlainObject(value))
    return Object.entries(value).some(([name, item]) => mentions(item, fields, name));
  if (typeof value !== 'string') return false;
  if (key === 'filter' || key === 'calculate' || key === 'expr') {
    // Match whole identifiers and quoted properties, including names containing spaces.
    for (const field of fields) {
      if (value.includes(JSON.stringify(field)) || value.includes(`'${field}'`)) return true;
    }
    return value.match(/[a-zA-Z_$][\w$]*/g)?.some((name) => fields.has(name)) ?? false;
  }
  return fields.has(value);
}

interface Series {
  name: string;
  shortened: boolean;
  /** Observed years; a value of zero is an observation, null and blank are not. */
  years: Set<number>;
  /** The part of each date after its year, which must agree for an annual series. */
  dayOfYear?: string;
}

function seriesGaps(rows: DataRow[], x: string, y: string, groups: string[]): AnnualCheck {
  const series = new Map<string, Series>();
  for (const row of rows) {
    if (!isPlainObject(row)) continue;
    const at = row[x];
    if (at === null || at === undefined || at === '') continue;
    const parsed = yearOf(at);
    if (!parsed) return { message: MESSAGES.notYears, gaps: [] };
    const values = groups.map((field) => row[field]);
    const key = JSON.stringify(values.map((value) => String(value ?? '__default__')));
    let entry = series.get(key);
    if (!entry) {
      const label = groups.length ? seriesName(values) : '';
      entry = {
        name: label.length > MAX_NAME ? `${label.slice(0, MAX_NAME - 1)}…` : label,
        shortened: label.length > MAX_NAME,
        years: new Set(),
      };
      series.set(key, entry);
    }
    entry.dayOfYear ??= parsed.rest;
    if (entry.dayOfYear !== parsed.rest) return { message: MESSAGES.irregular, gaps: [] };
    if (!observed(row[y])) continue;
    if (entry.years.has(parsed.year)) return { message: MESSAGES.repeated, gaps: [] };
    entry.years.add(parsed.year);
  }
  const checked = [...series.values()].filter((entry) => entry.years.size >= 2);
  if (!checked.length) return { message: MESSAGES.tooFew, gaps: [] };

  const skipped = series.size - checked.length;
  const suffix = skipped ? ` ${skipped} series had fewer than two observations.` : '';
  let truncated = false;
  const found: string[] = [];
  for (const entry of checked) {
    const ranges = missingRanges(entry.years);
    if (!ranges.length) continue;
    const listed = ranges
      .slice(0, MAX_RANGES)
      .map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`));
    if (ranges.length > MAX_RANGES) {
      const rest = ranges.length - MAX_RANGES;
      listed.push(`${rest} more ${rest === 1 ? 'gap' : 'gaps'}`);
      truncated = true;
    }
    truncated ||= entry.shortened;
    found.push(`${entry.name || 'The line'} is missing ${joinList(listed)}.`);
  }
  if (!found.length)
    return {
      message:
        (checked.length === 1
          ? 'No years are missing between the first and last values.'
          : `No years are missing in any of the ${checked.length} series.`) + suffix,
      gaps: [],
    };
  const gaps = found.slice(0, MAX_SERIES);
  if (found.length > MAX_SERIES) {
    const rest = found.length - MAX_SERIES;
    gaps.push(`${rest} more ${rest === 1 ? 'series has' : 'series have'} missing years.`);
    truncated = true;
  }
  const message =
    (checked.length === 1 && !checked[0].name
      ? 'The line is missing years between its first and last values.'
      : `${found.length} of ${checked.length} series ${found.length === 1 ? 'is' : 'are'} missing years.`) +
    suffix;
  return truncated ? { message, gaps } : { message, gaps, note: gaps.join(' ') };
}

/** Gaps between consecutive observed years, without enumerating the years themselves. */
function missingRanges(years: Set<number>): [number, number][] {
  const sorted = [...years].sort((a, b) => a - b);
  const ranges: [number, number][] = [];
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i] - sorted[i - 1] > 1) ranges.push([sorted[i - 1] + 1, sorted[i] - 1]);
  return ranges;
}

/** A whole year number, a four-digit year or an ISO date, with timestamps normalized to UTC. */
function yearOf(value: unknown): { year: number; rest: string } | undefined {
  if (typeof value === 'number')
    return Number.isInteger(value) && value >= MIN_YEAR && value <= MAX_YEAR
      ? { year: value, rest: '' }
      : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  const pattern = text.length === 4 ? 'YYYY' : text.length === 7 ? 'YYYY-MM' : 'ISO';
  const iso = readDate(text, pattern);
  if (!iso || !/^\d{4}/.test(iso)) return undefined;
  const year = Number(iso.slice(0, 4));
  return year >= MIN_YEAR ? { year, rest: iso.slice(4) } : undefined;
}

function observed(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
}

function seriesName(values: unknown[]): string {
  const parts = values.map((value) =>
    value === null || value === undefined || value === '' ? 'Unnamed series' : String(value),
  );
  return parts.join(' · ');
}

function joinList(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
