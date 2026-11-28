/**
 * The recipe: the ordered steps that turn a project's source rows into the
 * rows the chart plots. Types only.
 */

/** Who manages a step: the Data step, or a Visualize control (RFC 05's Columns). */
export type StepOwner = 'data' | 'columns';

/** Version 1's filter: keep rows whose field, as text, equals the value. RFC 04 adds operators. */
export interface FilterCondition {
  /** The source column the condition reads. */
  column: string;
  /** How the column's text is compared; only equality exists today. */
  op: 'equals';
  /** The text a row's value must equal, compared as `String(value ?? '')`. */
  value: string;
}

/** The summaries a summarize step can compute. */
export type SummaryOp = 'sum' | 'mean' | 'min' | 'max' | 'count';

/** A filter step: keeps the rows that match every condition. */
export interface FilterStep {
  kind: 'filter';
  match: 'all';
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
}

/**
 * One step of the recipe. Ids are stable: `v1-filter` and `v1-summary` for
 * migrated steps, `OperationContext.newId()` for new ones. At most one step is
 * a summarize step.
 */
export type RecipeStep = { id: string; owner: StepOwner } & (FilterStep | SummarizeStep);
