/** Validate the table author's selection before changing any column settings. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { totalChoices } from '../table/totals';
import { callInput, readBoolean, readObject } from './define';
import {
  type ColumnTarget,
  type ColumnTargetInput,
  findColumnIndex,
  readColumnTarget,
  tableOperation,
} from './table-target';
import { OperationInputError, OperationRefusedError } from './types';

interface Totals {
  show: boolean;
  columns?: ColumnTarget[];
}

function readTotals(input: unknown): Totals {
  const show = readBoolean(input, 'show');
  const { columns } = readObject(input, []);
  if (columns === undefined) return { show };
  if (!show || !Array.isArray(columns) || !columns.length)
    throw new OperationInputError(
      'To choose totals, set “show” to true and supply a non-empty list of columns.',
    );
  return { show, columns: columns.map(readColumnTarget) };
}

function withTotals(spec: TableSpec, { show, columns }: Totals): TableSpec {
  if (!columns) {
    if (!!spec.totalRow === show) return spec;
    const { totalRow: _old, ...rest } = spec;
    return show ? { ...rest, totalRow: true } : rest;
  }
  const allowed = new Set(totalChoices(spec).map((choice) => choice.index));
  const selected = new Set<number>();
  for (const target of columns) {
    const index = findColumnIndex(spec, target);
    if (!allowed.has(index))
      throw new OperationRefusedError('Choose a numeric column shown as a number, bar or heatmap.');
    if (selected.has(index))
      throw new OperationRefusedError('Choose each column to total only once.');
    selected.add(index);
  }
  return {
    ...spec,
    totalRow: spec.totalRow || true,
    columns: spec.columns.map((column, index) => ({ ...column, total: selected.has(index) })),
  };
}

/** Without a selection the original boolean command toggles the saved configuration. */
export const setTotalRow = tableOperation({
  name: 'table.setTotalRow',
  callInput: callInput<{ show: boolean; columns?: ColumnTargetInput[] }>(),
  parse: readTotals,
  label: ({ show, columns }) =>
    columns ? 'Choose columns to total' : show ? 'Show a totals row' : 'Hide the totals row',
  edit: withTotals,
});
