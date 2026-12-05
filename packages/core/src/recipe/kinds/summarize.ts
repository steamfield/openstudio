/** The summarize step kind: its saved shape, columns, run, label and rename. */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { inferField } from '../../document';
import { ProjectFormatError } from '../../errors';
import { isPlainObject, isStringList } from '../../project-format/fields';
import { groupIdentityField, summarizeTransform, summaryField } from '../summarize';
import type { SummarizeStep } from '../types';
import { type FieldMeta, renamedName, type StepKind, type StepOf } from './types';

const SUMMARY_OPS: readonly unknown[] = ['sum', 'mean', 'min', 'max', 'count'];
const PERIOD_UNITS: readonly unknown[] = ['year', 'quarter', 'month', 'week', 'day'];

/** Whether an optional period names a grouping field and a supported calendar unit. */
function isPeriod(period: unknown, groupby: string[]): boolean {
  if (period === undefined) return true;
  return (
    isPlainObject(period) &&
    Object.keys(period).every((key) => key === 'field' || key === 'unit') &&
    typeof period.field === 'string' &&
    groupby.includes(period.field) &&
    PERIOD_UNITS.includes(period.unit)
  );
}

/** "sum of value by Region, year", or "count of rows by Region" for a count. */
function summaryText({ op, field, groupby, period }: SummarizeStep): string {
  const measure = op === 'count' ? 'count of rows' : `${op} of ${field}`;
  const groups = groupby.map((key) => (key === period?.field ? `${key} (${period.unit})` : key));
  const last = period && groups.length > 1 ? groups.pop() : undefined;
  return `${measure} by ${groups.join(', ')}${last ? ` and ${last}` : ''}`;
}

/**
 * The grouped rows with the legacy transform identity, or the period pipeline identity.
 * @throws TypeError when a grouping value cannot be serialized as JSON.
 */
function summarizeRows(rows: DataRow[], step: StepOf<'summarize'>, source: DataRow[]): DataRow[] {
  // A filter can hide rows that contain reserved names. Use the full source to name the fields.
  const { transforms } = summarizeTransform(step, source);
  const identityField = groupIdentityField(source);
  return runTransforms(rows, transforms).map((row) => ({
    ...row,
    [identityField]: JSON.stringify([
      step.period ? transforms : transforms[0],
      step.groupby.map((key) => [typeof row[key], row[key] ?? null]),
    ]),
  }));
}

/** The grouped field metadata, summary measure and row identity. */
function summaryFields(step: SummarizeStep, before: FieldMeta, source: DataRow[]) {
  const { groupby, field, op, period } = step;
  const measure: FieldMetadata =
    op === 'count'
      ? { type: 'number', unit: 'rows', measure: 'row-count' }
      : { ...before?.[field], type: 'number' };
  return Object.fromEntries([
    ...groupby.map((key) => [
      key,
      key === period?.field ? { ...before?.[key], type: 'date' } : (before?.[key] ?? {}),
    ]),
    [summaryField(source, step), measure],
    [groupIdentityField(source), { type: 'text', role: 'identity' }],
  ]);
}

/**
 * The `summarize` step kind.
 * @throws ProjectFormatError from `after` when grouping fields are empty, repeated or missing, the measure is missing or grouped, or a period field is not a date.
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
      SUMMARY_OPS.includes(step.op) &&
      isPeriod(step.period, step.groupby)
    );
  },
  reads: (step) => [...new Set(step.op === 'count' ? step.groupby : [...step.groupby, step.field])],
  writes: (step, context) => [summaryField(context.source, step)],
  columns: (step, _before, { source }) =>
    new Set([...step.groupby, summaryField(source, step), groupIdentityField(source)]),
  after(step, before, context) {
    const { source } = context;
    const { groupby, field, op, period } = step;
    if (
      !groupby.length ||
      new Set(groupby).size !== groupby.length ||
      (op !== 'count' && (groupby.includes(field) || !before.columns.has(field))) ||
      groupby.some((key) => !before.columns.has(key))
    )
      throw new ProjectFormatError(
        'Choose distinct, available grouping fields and a separate summary field.',
      );
    if (
      period &&
      (before.fields?.[period.field]?.type ??
        inferField(source.map((row) => row[period.field]))) !== 'date'
    )
      throw new ProjectFormatError('Group by a period only on a date column.');
    return {
      columns: summarizeKind.columns(step, before.columns, context),
      fields: summaryFields(step, before.fields, source),
      identity: groupIdentityField(source),
    };
  },
  run: (rows, step, context) => summarizeRows(rows, step, context.source),
  label: (step) => `Summarized: ${summaryText(step)}`,
  renamed: (step, rename) => ({
    ...step,
    groupby: step.groupby.map((column) => renamedName(column, rename)),
    field: renamedName(step.field, rename),
    ...(step.period && {
      period: { ...step.period, field: renamedName(step.period.field, rename) },
    }),
  }),
};
