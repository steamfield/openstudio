/**
 * The table's shown and hidden fields, and moving, showing and hiding its columns. Works on the
 * spec and the settings kept for hidden columns; the operations write the project. Pure.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { visibleFields } from '../composition';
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

/** One column of a table spec. */
type TableColumn = TableSpec['columns'][number];

/** The priority the Table build (`chart-types/table.ts`) gives every column after the first two. */
const APPENDED_PRIORITY = 2;

/** A hidden field's heading: the label kept from its column, else its field label, else the field. */
function hiddenHeading(spec: TableSpec, field: string, stored?: StoredTableColumn): string {
  return stored?.label || spec.fields?.[field]?.label || field;
}

/**
 * The shown columns in order, then the data fields no column shows, in data order (first
 * appearance across `spec.data`). Row identity fields are left out, as the Table build (`chart-types/table.ts`) leaves them
 * out of a new table.
 * @param columns The project's `columns`, whose `tableColumn` gives a hidden field its heading.
 */
export function tableFields(
  spec: TableSpec,
  columns?: Readonly<Record<string, ColumnMeta>>,
): TableField[] {
  const shown = spec.columns.map((column, index) => ({
    field: column.key,
    heading: column.label || column.key,
    index,
  }));
  const shownFields = new Set(spec.columns.map((column) => column.key));
  const hidden = visibleFields(spec)
    .filter((field) => !shownFields.has(field))
    .map((field) => ({
      field,
      heading: hiddenHeading(spec, field, columns?.[field]?.tableColumn),
      index: null,
    }));
  return [...shown, ...hidden];
}

/** @throws {RangeError} When `index` is not an index in `spec.columns`. */
function requireColumnIndex(spec: TableSpec, index: number): void {
  if (Number.isSafeInteger(index) && index >= 0 && index < spec.columns.length) return;
  throw new RangeError(
    `Column index ${index} is out of range: the table has columns 0 to ${spec.columns.length - 1}.`,
  );
}

/**
 * `spec` with the column at `from` moved to `to`, the others keeping their order; `spec` itself
 * when `from === to`.
 * @throws {RangeError} When `from` or `to` is not an index in `spec.columns`.
 */
export function moveColumn(spec: TableSpec, from: number, to: number): TableSpec {
  requireColumnIndex(spec, from);
  requireColumnIndex(spec, to);
  if (from === to) return spec;
  const columns = [...spec.columns];
  const [moved] = columns.splice(from, 1);
  columns.splice(to, 0, moved);
  return { ...spec, columns };
}

/** The column the Table build (`chart-types/table.ts`) would give `field`, headed by its field label or the field. */
function defaultColumn(spec: TableSpec, field: string, explicit: boolean): TableColumn {
  return {
    key: field,
    label: spec.fields?.[field]?.label || field,
    sortable: true,
    priority: APPENDED_PRIORITY,
    ...(explicit && { total: false }),
  };
}

/**
 * `spec` with a column for `field` appended: `{ ...stored, key: field }` when settings were kept,
 * else `{ key, label, sortable: true, priority: 2 }` with `label` from `spec.fields[field].label`
 * or the field.
 */
export function withColumnShown(
  spec: TableSpec,
  field: string,
  stored?: StoredTableColumn,
  explicit = spec.columns.some((column) => column.total !== undefined),
): TableSpec {
  const column = stored ? { ...stored, key: field } : defaultColumn(spec, field, explicit);
  return { ...spec, columns: [...spec.columns, column] };
}

/**
 * `spec` without the column at `index`, and that column's settings without `key`, to keep in
 * `project.columns[key].tableColumn`.
 * @throws {RangeError} When `index` is not an index in `spec.columns`.
 */
export function withColumnHidden(
  spec: TableSpec,
  index: number,
): { spec: TableSpec; stored: StoredTableColumn } {
  requireColumnIndex(spec, index);
  const { key: _key, ...stored } = spec.columns[index];
  const columns = spec.columns.filter((_column, position) => position !== index);
  return { spec: { ...spec, columns }, stored };
}
