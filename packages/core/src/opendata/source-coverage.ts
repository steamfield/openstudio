/** Calendar values shared by query constraints and visible row observations. */
import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { type FieldType, fieldType } from '../document';
import { readDate } from '../reading/dates';
import type { Coverage, PeriodFact } from './source-facts';

/** A time field names the period itself, unlike a measure such as year_over_year_growth. */
export function timeField(field: string): boolean {
  return /^(?:(?:calendar|fiscal|survey|reporting|observation)[ _-])?(?:year|yr|fy|date|period|time)$/i.test(
    field,
  );
}

/** Calendar values use the editor's strict day and year checks. */
export function calendar(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return readDate(text, 'YYYY') ?? readDate(text, 'YYYY-MM') ?? readDate(text, 'ISO');
}

/** A numeric Time may be a duration. Only calendar values make it a period. */
export function columnYears(rows: readonly DataRow[], field: string, type: FieldType) {
  if (type !== 'date' && !timeField(field)) return;
  const years = new Set<string>();
  for (const row of rows) {
    const value = row[field];
    if (value == null || value === '') continue;
    const date = calendar(value);
    if (!date) return type === 'number' ? undefined : 'ambiguous';
    years.add(date.slice(0, 4));
  }
  return years.size ? years : undefined;
}

/** A visible column can establish years only when every nonempty cell is valid. */
export function observedPeriod(
  rows: DataRow[],
  fields: Record<string, FieldMetadata> | undefined,
  withheld: Set<string>,
): PeriodFact {
  let observed: PeriodFact = { kind: 'unavailable', reason: 'notStated' };
  for (const field of new Set(rows.flatMap(Object.keys))) {
    if (withheld.has(field)) continue;
    const years = columnYears(rows, field, fieldType(rows, field, fields));
    if (!years) continue;
    if (years === 'ambiguous' || observed.kind !== 'unavailable')
      return { kind: 'unavailable', reason: 'ambiguous' };
    observed = { kind: 'verified', field, coverage: { kind: 'values', values: [...years].sort() } };
  }
  return observed;
}

/** Whether a comparable calendar value satisfies the entire constraint. */
export function covers(coverage: Coverage, value: string): boolean {
  if (coverage.kind === 'values') return coverage.values.includes(value);
  return (
    (coverage.bounds[0] === '[' ? value >= coverage.from : value > coverage.from) &&
    (coverage.bounds[1] === ']' ? value <= coverage.to : value < coverage.to)
  );
}

type Bound = { value: string; inclusive: boolean };

/** A conjunction can restrict either end or name a finite set, in any order. */
export interface Limits {
  lower?: Bound;
  upper?: Bound;
  values?: Set<string>;
}

/** Tightens the given side, preferring an exclusive limit on equality. */
export function constrain(
  limits: Limits,
  side: 'lower' | 'upper',
  value: string,
  inclusive: boolean,
) {
  const old = limits[side];
  if (
    !old ||
    (side === 'lower' ? value > old.value : value < old.value) ||
    (value === old.value && !inclusive)
  )
    limits[side] = { value, inclusive };
}

function nonempty(from: string, to: string, bounds: string) {
  const day = (date: string) => (date.length === 4 ? Number(date) : Date.parse(date) / 86400000);
  return day(to) - day(from) >= Number(bounds[0] === '(') + Number(bounds[1] === ')');
}

/** Resolves an intersection without filling holes or claiming unbounded coverage. */
export function intersection(field: string, limits: Limits, accepted: boolean): PeriodFact {
  const { lower, upper, values } = limits;
  const kind = accepted ? 'verified' : 'unverified';
  const empty: PeriodFact = { kind: 'unavailable', reason: 'conflicting' };
  if (values) {
    const matching = [...values].filter(
      (value) =>
        (!lower || (lower.inclusive ? value >= lower.value : value > lower.value)) &&
        (!upper || (upper.inclusive ? value <= upper.value : value < upper.value)),
    );
    return matching.length
      ? { kind, field, coverage: { kind: 'values', values: matching.sort() } }
      : empty;
  }
  if (!lower || !upper) return { kind: 'unavailable', reason: 'ambiguous' };
  const bounds = lower.inclusive ? (upper.inclusive ? '[]' : '[)') : upper.inclusive ? '(]' : '()';
  const from = lower.value;
  const to = upper.value;
  return nonempty(from, to, bounds)
    ? { kind, field, coverage: { kind: 'range', from, to, bounds } }
    : empty;
}
