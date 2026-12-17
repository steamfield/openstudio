/**
 * Stacking (folding) columns into rows: the rows a stack step gives, and the columns, field
 * metadata and row identity it leaves behind for the steps and the chart after it.
 */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import type { FieldType } from '../import/types';
import type { RecipeStep, StackStep } from './types';

/** A recipe step of kind `stack`. */
export type StackRecipeStep = Extract<RecipeStep, { kind: 'stack' }>;

/** A stack may reuse a folded input's name, but its output is a different column. */
export function stackOutputs(recipe: readonly RecipeStep[]): Set<string> {
  return new Set(recipe.flatMap((step) => (step.kind === 'stack' ? [step.key, step.value] : [])));
}

/** The identity field a stack writes, before any "_" prefix that keeps it off a real column. */
const STACK_IDENTITY = '_studioStack';

/** Names the identity field a stack writes: `_studioStack`, prefixed with "_" until it names none of `columns`. */
export function stackIdentityField(columns: Iterable<string>): string {
  const taken = new Set(columns);
  let field = STACK_IDENTITY;
  while (taken.has(field)) field = `_${field}`;
  return field;
}

/** The row without the folded columns. */
function keptColumns(row: DataRow, folded: ReadonlySet<string>): DataRow {
  return Object.fromEntries(Object.entries(row).filter(([column]) => !folded.has(column)));
}

/**
 * The rows with `step.columns` folded, without mutating them: for each row in order, one row per
 * listed column in the step's order, with `step.key` holding the column's name, `step.value` its
 * value and every other column carried over. Each row gets the identity field `_studioStack`
 * (prefixed with "_" until it names no column of `rows`), holding the JSON of the row's identity
 * and the column name. The identity is the previous stack's identity field when the rows came
 * from one, else the `key` value, so a second stack's rows stay distinct.
 * @param key - The source identity field, such as `_rowId`, whose value each identity carries;
 *   undefined when the source has none, and then the row's position in `rows` is used.
 * @throws Never.
 */
export function stackRows(
  rows: readonly DataRow[],
  step: StackRecipeStep,
  key: string | undefined,
): DataRow[] {
  const identity = stackIdentityField(rows.flatMap(Object.keys));
  const folded = new Set(step.columns);
  // Each earlier stack wrote its identity under one fewer "_", and its rows repeat the source key.
  const previous = identity === STACK_IDENTITY ? undefined : identity.slice(1);
  return rows.flatMap((row, index) => {
    const kept = keptColumns(row, folded);
    const sourceId = key === undefined ? index : row[key];
    const rowId = previous === undefined ? sourceId : (row[previous] ?? sourceId);
    return step.columns.map((column) => ({
      ...kept,
      [step.key]: column,
      [step.value]: row[column] ?? null,
      [identity]: JSON.stringify([rowId, column]),
    }));
  });
}

/** The columns after a stack, and the name of the identity field it writes. */
export interface StackedColumns {
  columns: Set<string>;
  identity: string;
}

/** The columns after `step` runs over rows with `columns`: the folded ones gone, its key, value and identity there. */
export function stackedColumns(columns: ReadonlySet<string>, step: StackStep): StackedColumns {
  const identity = stackIdentityField(columns);
  const kept = [...columns].filter((column) => !step.columns.includes(column));
  return { columns: new Set([...kept, step.key, step.value, identity]), identity };
}

/**
 * The field metadata after `step`: the folded columns' entries gone, the key as text, the value
 * as `valueType` (the type the folded columns share), and the identity field marked as one, so
 * the chart's field pickers leave it out.
 */
export function stackedFields(
  fields: Readonly<Record<string, FieldMetadata>>,
  step: StackStep,
  identity: string,
  valueType: FieldType,
): Record<string, FieldMetadata> {
  const kept = Object.entries(fields).filter(([column]) => !step.columns.includes(column));
  return Object.fromEntries([
    ...kept,
    [step.key, { type: 'text' }],
    [step.value, { type: valueType }],
    [identity, { type: 'text', role: 'identity' }],
  ]);
}
