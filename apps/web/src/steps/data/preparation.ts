/** Choices and labels for the Data step's draft filter and summary. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { counted } from '@openstudio/core/geography/wording';
import type { Preparation } from '@openstudio/core/project';
import { KIND_NAMES } from '@openstudio/core/recipe/labels';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import type { SelectOption } from '../../ui';
import { fieldOptions, NONE, withNone } from '../field-options';
import { gridColumns } from './grid';

/** A summary operation. */
export type SummaryOp = NonNullable<Preparation['summary']>['op'];

/** The individual-observation option followed by the available summary operations. */
export const SUMMARY_OPTIONS: readonly SelectOption<string>[] = [
  { value: NONE, label: 'Keep individual observations' },
  { value: 'sum', label: 'Sum' },
  { value: 'mean', label: 'Mean' },
  { value: 'min', label: 'Minimum' },
  { value: 'max', label: 'Maximum' },
  { value: 'count', label: 'Count of rows' },
];

/** Field choices that retain the active field when it exists or no rows reach the filter. */
export function filterFieldOptions(
  rows: DataRow[],
  fields: Record<string, FieldMetadata> | undefined,
  activeField?: string,
): SelectOption<string>[] {
  const columns = gridColumns(rows, fields);
  if (
    activeField &&
    !columns.includes(activeField) &&
    (!rows.length || rows.some((row) => Object.hasOwn(row, activeField)))
  )
    columns.push(activeField);
  return fieldOptions(rows, fields, columns);
}

/** Distinct filter values in first-seen order, with "(missing)" first. */
export function filterValueOptions(
  source: DataRow[],
  field: string,
  activeValue?: string,
): SelectOption<string>[] {
  const values = new Set(source.map((row) => String(row[field] ?? '')));
  if (activeValue) values.add(activeValue);
  values.delete('');
  return withNone(
    Array.from(values, (label) => ({ label, value: label })),
    '(missing)',
  );
}

/** Changes or removes the summary operation while retaining grouping fields. */
export function withSummaryOp(
  draft: Preparation,
  op: SummaryOp | undefined,
  numbers: readonly string[],
): Preparation {
  if (!op) return draft.filter ? { filter: draft.filter } : {};
  return {
    ...draft,
    summary: {
      op,
      groupby: draft.summary?.groupby ?? [],
      ...(draft.summary?.period ? { period: draft.summary.period } : {}),
      field: op === 'count' ? '' : draft.summary?.field || numbers[0] || '',
    },
  };
}

/** Sets the summarized field and removes it from group-by. */
export function withSummaryField(draft: Preparation, field: string): Preparation {
  const { summary } = draft;
  if (!summary) return draft;
  const groupby = summary.groupby.filter((key) => key !== field);
  const { period, ...rest } = summary;
  return {
    ...draft,
    summary: {
      ...rest,
      field,
      groupby,
      ...(period && groupby.includes(period.field) ? { period } : {}),
    },
  };
}

/** Adds or removes a grouping field, leaving a draft without a summary alone. */
export function withGroupBy(draft: Preparation, field: string, on: boolean): Preparation {
  const { summary } = draft;
  if (!summary) return draft;
  const groupby = on
    ? [...new Set([...summary.groupby, field])]
    : summary.groupby.filter((key) => key !== field);
  const { period, ...rest } = summary;
  return {
    ...draft,
    summary: { ...rest, groupby, ...(period && groupby.includes(period.field) ? { period } : {}) },
  };
}

/** The reason a draft cannot be applied, if any. */
export function applyBlocker(draft: Preparation): string | undefined {
  const { summary } = draft;
  if (!summary) return undefined;
  if (!summary.groupby.length) return 'Choose at least one grouping field.';
  if (summary.op !== 'count' && !summary.field) return 'Choose a field to summarize.';
  return undefined;
}

/** The source and prepared row counts, followed by the summary operation if present. */
export function preparationLine(
  sourceCount: number,
  preparedCount: number,
  draft: Preparation,
): string {
  const rows = `${counted(sourceCount, 'source row')}, ${counted(preparedCount, 'prepared row')}`;
  const { summary } = draft;
  if (!summary) return rows;
  return summary.op === 'count'
    ? `${rows}, count of rows`
    : `${rows}, ${summary.op} of ${summary.field}`;
}

/**
 * The Recipe section's meta: the kinds of its Data steps in recipe order, each once, such as
 * "Filter, summary"; then "Columns" when Columns manages a step, or "Managed in Columns" when
 * every step is managed there; "No steps" for an empty recipe.
 */
export function recipeMeta(recipe: readonly RecipeStep[]): string {
  const kinds = [
    ...new Set(recipe.filter((step) => step.owner === 'data').map((step) => KIND_NAMES[step.kind])),
  ];
  const data = kinds.map((kind, index) => (index ? kind.toLowerCase() : kind)).join(', ');
  if (recipe.some((step) => step.owner === 'columns'))
    return data ? `${data}, Columns` : 'Managed in Columns';
  return data || 'No steps';
}
