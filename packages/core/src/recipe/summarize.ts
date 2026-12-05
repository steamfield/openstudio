/** Builds the period and aggregate transforms and names the fields a summary writes. */

import type { DataRow, TimeUnitTransform, Transform } from '@opendata-ai/openchart-core';
import type { RecipeStep, SummarizeStep, SummaryPeriodUnit } from './types';

/** A recipe step of kind `summarize`. */
export type SummarizeRecipeStep = Extract<RecipeStep, { kind: 'summarize' }>;

/** Names the summary identity field without shadowing any source column. */
export function groupIdentityField(source: DataRow[]): string {
  const fields = new Set(source.flatMap(Object.keys));
  let key = '_studioGroup';
  while (fields.has(key)) key = `_${key}`;
  return key;
}

/** Names the summary measure, reserving a new source-independent column for a count. */
export function summaryField(
  source: DataRow[],
  summary: Pick<SummarizeStep, 'field' | 'op'>,
): string {
  if (summary.op !== 'count') return summary.field;
  const names = new Set(source.flatMap(Object.keys));
  let field = 'Row count';
  while (names.has(field)) field = `_${field}`;
  return field;
}

const UNIT: Record<SummaryPeriodUnit, TimeUnitTransform['timeUnit']> = {
  year: 'year',
  quarter: 'yearquarter',
  month: 'yearmonth',
  week: 'yearweek',
  day: 'yearmonthdate',
};

/** The calendar periods supported by summary grouping. */
export const PERIOD_UNITS = Object.keys(UNIT) as SummaryPeriodUnit[];

/**
 * The period and aggregate transforms `step` runs over `source`, and the name of the column
 * it writes: the summarized field, or "Row count" for a count (prefixed with
 * "_" until it names no source column).
 */
export function summarizeTransform(
  step: SummarizeRecipeStep,
  source: DataRow[],
): { transforms: Transform[]; outputField: string } {
  const { groupby, field, op, period } = step;
  const outputField = summaryField(source, step);
  const transforms: Transform[] = [];
  if (period)
    transforms.push({
      timeUnit: UNIT[period.unit],
      field: period.field,
      as: period.field,
      utc: true,
      output: 'start',
    });
  transforms.push({ aggregate: [{ field, op, as: outputField }], groupby });
  return { transforms, outputField };
}
