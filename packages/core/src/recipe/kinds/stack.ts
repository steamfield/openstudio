/** The stack step kind: its saved shape, columns, run, label and rename. */

import { fieldType } from '../../document';
import { ProjectFormatError } from '../../errors';
import { isStringList } from '../../project-format/fields';
import { stackedColumns, stackedFields, stackRows } from '../stack';
import { renamedName, type StepKind, type StepOf } from './types';

/** The sentence for a stack whose key or value name is empty or already a column. */
const HEADING_SENTENCE = 'Give every column a unique, nonempty heading.';

/**
 * The `stack` step kind.
 * @throws ProjectFormatError from `after` when a folded column is missing or an output name is taken or empty.
 * @throws TypeError from `run` when a row identity cannot be serialized as JSON.
 */
export const stackKind: StepKind<StepOf<'stack'>> = {
  kind: 'stack',
  fieldNames: ['columns', 'key', 'value'],
  isFields(step) {
    return (
      isStringList(step.columns) &&
      step.columns.length >= 2 &&
      typeof step.key === 'string' &&
      step.key !== '' &&
      typeof step.value === 'string' &&
      step.value !== ''
    );
  },
  reads: (step) => [...new Set(step.columns)],
  writes: (step) => [step.key, step.value],
  columns: (step, before) => stackedColumns(before, step).columns,
  after(step, before, context) {
    if (step.columns.some((column) => !before.columns.has(column)))
      throw new ProjectFormatError('The stacked columns are missing from the source.');
    const kept = [...before.columns].filter((column) => !step.columns.includes(column));
    const { key, value } = step;
    if (!key || !value || key === value || kept.includes(key) || kept.includes(value))
      throw new ProjectFormatError(HEADING_SENTENCE);
    const { columns, identity } = stackedColumns(before.columns, step);
    const valueType = fieldType(context.source, step.columns[0] ?? '', before.fields);
    const fields = stackedFields(before.fields ?? {}, step, identity, valueType);
    return { columns, fields, identity };
  },
  run: (rows, step, context) => stackRows(rows, step, context.sourceKey),
  label: (step) => `Stacked ${step.columns.length} columns into ${step.key} / ${step.value}`,
  renamed: (step, rename) => ({
    ...step,
    columns: step.columns.map((column) => renamedName(column, rename)),
  }),
};
