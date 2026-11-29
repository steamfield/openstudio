/**
 * The table's shown and hidden fields, and moving, showing and hiding its columns. Works on the
 * spec and the settings kept for hidden columns; the operations write the project. Pure.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { ColumnMeta, StoredTableColumn } from '../project-format/types';

/** One row of the column list: a column the table shows, or a data field it does not. */
export interface TableField {
  /** The data field. */
  field: string;
  /** A shown column's label or key; a hidden field's kept label, else its `spec.fields` label, else the field. */
  heading: string;
  /** The column's position in `spec.columns`, or null when the table does not show the field. */
  index: number | null;
}

/**
 * The shown columns in order, then the data fields no column shows, in data order (first
 * appearance across `spec.data`).
 * @param columns The project's `columns`, whose `tableColumn` gives a hidden field its heading.
 */
export function tableFields(
  _spec: TableSpec,
  _columns?: Readonly<Record<string, ColumnMeta>>,
): TableField[] {
  throw new Error('not implemented');
}

/**
 * `spec` with the column at `from` moved to `to`, the others keeping their order; `spec` itself
 * when `from === to`.
 * @throws {RangeError} When `from` or `to` is not an index in `spec.columns`.
 */
export function moveColumn(_spec: TableSpec, _from: number, _to: number): TableSpec {
  throw new Error('not implemented');
}

/**
 * `spec` with a column for `field` appended: `{ key: field, ...stored }` when settings were kept,
 * else `{ key, label, sortable: true, priority: 2 }` with `label` from `spec.fields[field].label`
 * or the field.
 */
export function withColumnShown(
  _spec: TableSpec,
  _field: string,
  _stored?: StoredTableColumn,
): TableSpec {
  throw new Error('not implemented');
}

/**
 * `spec` without the column at `index`, and that column's settings without `key`, to keep in
 * `project.columns[key].tableColumn`.
 * @throws {RangeError} When `index` is not an index in `spec.columns`.
 */
export function withColumnHidden(
  _spec: TableSpec,
  _index: number,
): { spec: TableSpec; stored: StoredTableColumn } {
  throw new Error('not implemented');
}
