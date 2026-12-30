/** Operation lists that summarize repeated categories or display every row. */

import { chartTypeDef } from '../chart-types/registry';
import { RepeatedObservationsError } from '../composition';
import { fieldType } from '../document';
import { numericSeriesYear } from '../opendata/import-line';
import type { StudioProject } from '../project';
import { applyOperations } from './apply';
import type { TypedOperationCall } from './registry';
import { sourceColumnNames } from './source-rows';

/**
 * A Data edit or chart choice that can run after repeat recovery.
 * @throws Never.
 */
export type RepeatRetry = Extract<
  TypedOperationCall,
  { name: 'chartType.choose' | `data.${string}` }
>;

/**
 * Whether a call can be retried after a summary or a switch to a table.
 * @throws Never.
 */
export function isRepeatRetry(call: TypedOperationCall): call is RepeatRetry {
  return call.name === 'chartType.choose' || call.name.startsWith('data.');
}

/**
 * A repeat recovery applied as one undoable edit.
 * @throws Never.
 */
export interface RepeatFix {
  label: 'Sum' | 'Average' | 'Show a table' | `Read ${string} as a date`;
  calls: TypedOperationCall[];
  undoLabel: string;
}

/**
 * Keeps only recoveries whose dry run succeeds on the present project, without changing it.
 * @throws Never.
 */
export function availableRepeatFixes(
  project: StudioProject,
  error: RepeatedObservationsError,
  retry?: RepeatRetry,
): RepeatFix[] {
  let id = 0;
  const context = { now: () => 0, newId: () => `repeat-fix-${++id}` };
  const fixes = repeatFixes(error, retry);
  if (retry?.name === 'chartType.choose') {
    const columns = sourceColumnNames(project).map((field) => ({
      field,
      type: fieldType(project.source, field, project.sourceFields),
    }));
    const column = numericSeriesYear(columns, project.source);
    if (column) {
      const label = `Read ${column} as a date` as const;
      fixes.unshift({
        label,
        calls: [
          {
            name: 'data.setColumnType',
            input: { column, type: 'date', format: { type: 'date', date: 'YYYY' } },
          },
          retry,
        ],
        undoLabel: `${label} and choose ${chartTypeDef(retry.input.type)?.name}`,
      });
    }
  }
  return fixes.filter((fix) => applyOperations(project, fix.calls, context, fix.undoLabel).ok);
}

/**
 * Offers summaries before the refused change, or a table before a refused Data edit.
 * @throws Never.
 */
export function repeatFixes(error: RepeatedObservationsError, retry?: RepeatRetry): RepeatFix[] {
  const retried = retry ? [retry] : [];
  const table: TypedOperationCall = { name: 'chartType.choose', input: { type: 'table' } };
  const beforeSummary = retry?.name === 'chartType.choose' ? [table] : [];
  // Run the filter after the date conversion so it sees the blanks the conversion creates.
  const dated: TypedOperationCall[] =
    retry?.name === 'data.setColumnType' &&
    retry.input.type === 'date' &&
    error.blankRows > 0 &&
    error.groupby[0] === retry.input.column
      ? [
          {
            name: 'recipe.setFilter',
            input: { match: 'all', conditions: [{ column: retry.input.column, op: 'isNotEmpty' }] },
          },
        ]
      : [];
  const summary = { groupby: [...error.groupby], field: error.field };
  return [
    {
      label: 'Sum',
      calls: [
        ...beforeSummary,
        { name: 'data.setSummary', input: { ...summary, op: 'sum' } },
        ...retried,
        ...dated,
      ],
      undoLabel: 'Sum repeated categories',
    },
    {
      label: 'Average',
      calls: [
        ...beforeSummary,
        { name: 'data.setSummary', input: { ...summary, op: 'mean' } },
        ...retried,
        ...dated,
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
