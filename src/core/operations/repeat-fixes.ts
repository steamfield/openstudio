/** Operation lists that summarize repeated categories or display every row. */

import { RepeatedObservationsError } from '../composition';
import type { TypedOperationCall } from './registry';

/**
 * A Data edit or chart choice that can run after repeat recovery.
 * @throws Never.
 */
export type RepeatRetry = Extract<
  TypedOperationCall,
  { name: 'chartType.choose' | `data.${string}` }
>;

/**
 * A repeat recovery applied as one undoable edit.
 * @throws Never.
 */
export interface RepeatFix {
  label: 'Sum' | 'Average' | 'Show a table';
  calls: TypedOperationCall[];
  undoLabel: string;
}

/**
 * Offers summaries before the refused change, or a table before a refused Data edit.
 * @throws Never.
 */
export function repeatFixes(error: RepeatedObservationsError, retry?: RepeatRetry): RepeatFix[] {
  const retried = retry ? [retry] : [];
  const table: TypedOperationCall = { name: 'chartType.choose', input: { type: 'table' } };
  const beforeSummary = retry?.name === 'chartType.choose' ? [table] : [];
  const summary = { groupby: [...error.groupby], field: error.field };
  return [
    {
      label: 'Sum',
      calls: [
        ...beforeSummary,
        { name: 'data.setSummary', input: { ...summary, op: 'sum' } },
        ...retried,
      ],
      undoLabel: 'Sum repeated categories',
    },
    {
      label: 'Average',
      calls: [
        ...beforeSummary,
        { name: 'data.setSummary', input: { ...summary, op: 'mean' } },
        ...retried,
      ],
      undoLabel: 'Average repeated categories',
    },
    {
      label: 'Show a table',
      calls: [table, ...(retry?.name === 'chartType.choose' ? [] : retried)],
      undoLabel: 'Show a table',
    },
  ];
}

/**
 * The repeated categories behind a refusal, found by walking its causes.
 * @throws Never.
 */
export function repeatsCause(cause: unknown): RepeatedObservationsError | undefined {
  while (cause instanceof Error) {
    if (cause instanceof RepeatedObservationsError) return cause;
    cause = cause.cause;
  }
  return undefined;
}
