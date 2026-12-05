/** The summarize step kind: its saved shape, columns, run, label and rename. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../../errors';
import { isStringList } from '../../project-format/fields';
import { groupIdentityField, summarizeTransform, summaryField } from '../summarize';
import type { SummarizeStep } from '../types';
import { renamedName, type StepKind, type StepOf } from './types';

const SUMMARY_OPS: readonly unknown[] = ['sum', 'mean', 'min', 'max', 'count'];

/** "sum of value by Region, year", or "count of rows by Region" for a count. */
function summaryText({ op, field, groupby }: SummarizeStep): string {
  const measure = op === 'count' ? 'count of rows' : `${op} of ${field}`;
  return `${measure} by ${groupby.join(', ')}`;
}

/**
 * The grouped rows with an identity derived from the transform and grouping values.
 * @throws TypeError when a grouping value cannot be serialized as JSON.
 */
function summarizeRows(rows: DataRow[], step: StepOf<'summarize'>, source: DataRow[]): DataRow[] {
  // A filter can hide rows that contain reserved names. Use the full source to name the fields.
  const { transform } = summarizeTransform(step, source);
  const identityField = groupIdentityField(source);
  return runTransforms(rows, [transform]).map((row) => ({
    ...row,
    [identityField]: JSON.stringify([
      transform,
      step.groupby.map((key) => [typeof row[key], row[key] ?? null]),
    ]),
  }));
}

/**
 * The `summarize` step kind.
 * @throws ProjectFormatError from `after` when grouping fields are empty, repeated or missing, or the measure is missing or grouped.
 * @throws Error from `run` when the aggregate transform fails.
 * @throws TypeError from `run` when a grouping value cannot be serialized as JSON.
 */
export const summarizeKind: StepKind<StepOf<'summarize'>> = {
  kind: 'summarize',
  fieldNames: ['groupby', 'field', 'op', 'period'],
  isFields(step) {
    return (
      isStringList(step.groupby) &&
      step.groupby.length > 0 &&
      typeof step.field === 'string' &&
      SUMMARY_OPS.includes(step.op)
    );
  },
  reads: (step) => [...new Set(step.op === 'count' ? step.groupby : [...step.groupby, step.field])],
  writes: (step, context) => [summaryField(context.source, step)],
  columns: (step, _before, { source }) =>
    new Set([...step.groupby, summaryField(source, step), groupIdentityField(source)]),
  after(step, before, context) {
    const { source } = context;
    const { groupby, field, op } = step;
    if (
      !groupby.length ||
      new Set(groupby).size !== groupby.length ||
      (op !== 'count' && (groupby.includes(field) || !before.columns.has(field))) ||
      groupby.some((key) => !before.columns.has(key))
    )
      throw new ProjectFormatError(
        'Choose distinct, available grouping fields and a separate summary field.',
      );
    const outputField = summaryField(source, step);
    const identity = groupIdentityField(source);
    const measure: FieldMetadata =
      op === 'count'
        ? { type: 'number', unit: 'rows', measure: 'row-count' }
        : { ...before.fields?.[field], type: 'number' };
    const fields = Object.fromEntries([
      ...groupby.map((key) => [key, before.fields?.[key] ?? {}]),
      [outputField, measure],
      [identity, { type: 'text', role: 'identity' }],
    ]);
    return { columns: summarizeKind.columns(step, before.columns, context), fields, identity };
  },
  run: (rows, step, context) => summarizeRows(rows, step, context.source),
  label: (step) => `Summarized: ${summaryText(step)}`,
  renamed: (step, rename) => ({
    ...step,
    groupby: step.groupby.map((column) => renamedName(column, rename)),
    field: renamedName(step.field, rename),
  }),
};
