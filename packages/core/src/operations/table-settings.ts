/** Table-wide operations: the default sort, the sticky first column and the totals row. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { callInput, readBoolean, readObject, readOneOf } from './define';
import { requireShownField, tableOperation } from './table-target';
import { type AnyOperationDef, OperationInputError } from './types';

const DIRECTIONS = ['asc', 'desc'] as const;
type Sort = NonNullable<TableSpec['sort']>;

/** The requested default sort, where a null column means data order. */
type SortRequest = Sort | null;

function readSort(input: unknown): SortRequest {
  const { column } = readObject(input, []);
  if (column === null) return null;
  if (typeof column !== 'string')
    throw new OperationInputError(
      '“column” must be a shown column’s field, or null for data order.',
    );
  return { column, direction: readOneOf(input, 'direction', DIRECTIONS) };
}

function sortLabel(sort: SortRequest, spec: TableSpec): string {
  if (!sort) return 'Show the table in data order';
  const column = requireShownField(spec, sort.column);
  return `Sort the table by ${column.label || column.key}, ${sort.direction === 'asc' ? 'ascending' : 'descending'}`;
}

/** `spec` sorted by `sort`, or with no sort key for data order; `spec` itself when nothing changes. */
function withSort(spec: TableSpec, sort: SortRequest): TableSpec {
  if (sort) requireShownField(spec, sort.column);
  if (sort?.column === spec.sort?.column && sort?.direction === spec.sort?.direction) return spec;
  const { sort: _previous, ...rest } = spec;
  return sort ? { ...rest, sort } : rest;
}

/** `spec` with `key` set to true, or without the key when false; `spec` itself when nothing changes. */
function withFlag(spec: TableSpec, key: 'stickyFirstColumn' | 'totalRow', on: boolean): TableSpec {
  if ((spec[key] ?? false) === on) return spec;
  const { [key]: _previous, ...rest } = spec;
  return on ? { ...rest, [key]: true } : rest;
}

/** `table.setSort`, `table.setStickyFirstColumn` and `table.setTotalRow`, in registry order. */
export const tableSettingsOperations = [
  tableOperation({
    name: 'table.setSort',
    callInput: callInput<
      | { column: null; direction?: Sort['direction'] }
      | ({ column: string } & Pick<Sort, 'direction'>)
    >(),
    parse: readSort,
    label: sortLabel,
    edit: withSort,
  }),
  tableOperation({
    name: 'table.setStickyFirstColumn',
    callInput: callInput<{ sticky: boolean }>(),
    parse: (input) => readBoolean(input, 'sticky'),
    label: (sticky) =>
      sticky ? 'Keep the first column in view' : 'Let the first column scroll away',
    edit: (spec, sticky) => withFlag(spec, 'stickyFirstColumn', sticky),
  }),
  tableOperation({
    name: 'table.setTotalRow',
    callInput: callInput<{ show: boolean }>(),
    parse: (input) => readBoolean(input, 'show'),
    label: (show) => (show ? 'Show a totals row' : 'Hide the totals row'),
    edit: (spec, show) => withFlag(spec, 'totalRow', show),
  }),
] as const satisfies readonly AnyOperationDef[];
