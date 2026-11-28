import type { DataRow } from '@opendata-ai/openchart-core';
import type { Preparation } from '../../project';
import type { SelectOption } from '../../ui';

/**
 * Lane a. The recipe's draft logic: filter values, the summary choice, group-by
 * and the lines the recipe shows. Pure: ports PreparationPanel.tsx:17-175.
 * `SUMMARY_OPTIONS` is declared with its final type; lane a fills it.
 */

/** A summary operation. */
export type SummaryOp = NonNullable<Preparation['summary']>['op'];

/**
 * NONE "Keep individual observations", then sum "Sum", mean "Mean", min
 * "Minimum", max "Maximum", count "Count of rows".
 */
export const SUMMARY_OPTIONS: readonly SelectOption<string>[] = [];

/**
 * "Keep value" options for `field`: NONE labelled "(missing)" first for the empty
 * value, then each distinct value of the field as text, in first-seen order, once.
 */
export function filterValueOptions(source: DataRow[], field: string): SelectOption<string>[] {
  void source;
  void field;
  throw new Error('not implemented');
}

/**
 * `draft` with its summary set to `op`, or without a summary for undefined. Count
 * clears the field; any other op keeps the draft's field or takes the first of
 * `numbers`. Group-by is kept.
 */
export function withSummaryOp(
  draft: Preparation,
  op: SummaryOp | undefined,
  numbers: readonly string[],
): Preparation {
  void draft;
  void op;
  void numbers;
  throw new Error('not implemented');
}

/** `draft` summarizing `field`, which leaves group-by; unchanged without a summary. */
export function withSummaryField(draft: Preparation, field: string): Preparation {
  void draft;
  void field;
  throw new Error('not implemented');
}

/** `draft` grouping by `field` when `on`, else not; unchanged without a summary. */
export function withGroupBy(draft: Preparation, field: string, on: boolean): Preparation {
  void draft;
  void field;
  void on;
  throw new Error('not implemented');
}

/**
 * Why "Apply preparation" is disabled, or undefined when it can apply: "Choose
 * at least one grouping field." for a summary without group-by, and "Choose a
 * field to summarize." for a non-count summary without a field.
 */
export function applyBlocker(draft: Preparation): string | undefined {
  void draft;
  throw new Error('not implemented');
}

/**
 * The recipe's summary line, such as "4 source rows, 2 prepared rows, mean of
 * value", "…, count of rows", or "4 source rows, 4 prepared rows" with no summary.
 */
export function preparationLine(
  sourceCount: number,
  preparedCount: number,
  draft: Preparation,
): string {
  void sourceCount;
  void preparedCount;
  void draft;
  throw new Error('not implemented');
}

/** The Recipe section's meta: "No steps", "Filter", "Summary" or "Filter, summary". */
export function recipeMeta(preparation: Preparation): string {
  void preparation;
  throw new Error('not implemented');
}
