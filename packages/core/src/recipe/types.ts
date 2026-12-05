/**
 * The recipe: the ordered steps that turn a project's source rows into the
 * rows the chart plots. Types only.
 */

import type {
  BinTransform,
  CalculateTransform,
  DownsampleTransform,
  JoinAggregateTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';

/** Who manages a step: the Data step, or a Visualize control (RFC 05's Columns). */
export type StepOwner = 'data' | 'columns';

/** The comparisons that take one value: equals, not equals, greater, greater or equal, less, less or equal. */
export type SingleValueOp = 'equals' | 'notEquals' | 'gt' | 'gte' | 'lt' | 'lte';

/** The comparisons that take no value. */
export type EmptinessOp = 'isEmpty' | 'isNotEmpty';

/** Every comparison a filter condition can make. */
export type FilterOp = SingleValueOp | 'oneOf' | EmptinessOp;

/**
 * One condition of a filter, on one source column. Values are stored canonical, not as typed: a
 * number as `String(n)` ("1234.5"), a date as its stored ISO text ("2020-03"), text as written.
 * Comparisons read them in the column's format: numbers numerically, dates by ISO text, text
 * with `localeCompare` for order and exact text for equality (`String(value ?? '')`), so
 * version 1's `{ op: 'equals' }` keeps matching the same rows.
 */
export type FilterCondition = { column: string } & (
  | { op: SingleValueOp; value: string }
  | { op: 'oneOf'; values: string[] }
  | { op: EmptinessOp }
);

/** The calendar periods a summary can group a date column by, read as UTC. */
export type SummaryPeriodUnit = 'year' | 'quarter' | 'month' | 'week' | 'day';

/** The summaries a summarize step can compute. */
export type SummaryOp = 'sum' | 'mean' | 'min' | 'max' | 'count';

/** A filter step: keeps the rows that match every condition (`all`) or at least one (`any`). */
export interface FilterStep {
  kind: 'filter';
  match: 'all' | 'any';
  conditions: FilterCondition[];
}

/** A summarize step: one row per group, with `op` over `field` (or a row count). */
export interface SummarizeStep {
  kind: 'summarize';
  /** The grouping columns, in order; never empty. */
  groupby: string[];
  /** The summarized column; ignored by `count`. */
  field: string;
  op: SummaryOp;
  /**
   * Groups `field` (a date column in `groupby`) by calendar period: each date becomes its
   * period's first day, read as UTC, before grouping. Absent groups by exact value.
   */
  period?: { field: string; unit: SummaryPeriodUnit };
}

/** One sort key: a column and which way it runs. Empty values sort last both ways. */
export interface SortKey {
  column: string;
  direction: 'ascending' | 'descending';
}

/** A sort step: orders the rows by each key in turn; never empty in a saved recipe. */
export interface SortStep {
  kind: 'sort';
  by: SortKey[];
}

/**
 * A stack (fold): each listed column becomes a row with `key` holding its name and `value` its
 * value; the other columns carry over. Rows come out per source row in source order, and each
 * gets the identity field `_studioStack` (JSON of the source row id and the column name).
 */
export interface StackStep {
  kind: 'stack';
  /** The columns folded into rows, at least two, all of one type. */
  columns: string[];
  /** The new column holding each folded column's name. */
  key: string;
  /** The new column holding each folded column's value. */
  value: string;
}

/** The row-preserving OpenChart transforms a derive step can hold: one per step. */
export type DeriveTransform =
  | CalculateTransform
  | WindowTransform
  | JoinAggregateTransform
  | BinTransform
  | DownsampleTransform;

/**
 * A derive step: one row-preserving OpenChart transform run over the rows the steps before it
 * leave. Derive steps form the recipe's tail and write only new column names.
 */
export interface DeriveStep {
  kind: 'derive';
  transform: DeriveTransform;
}

/**
 * One step of the recipe. Ids are stable: `v1-filter` and `v1-summary` for
 * migrated steps, `OperationContext.newId()` for new ones. At most one step is
 * a summarize step, and at most one stack is owned by Columns (it sits after
 * every other non-summary step and before the summary).
 */
export type RecipeStep = { id: string; owner: StepOwner } & (
  | FilterStep
  | SummarizeStep
  | SortStep
  | StackStep
  | DeriveStep
);
