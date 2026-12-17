/** Column order and visibility operations: moving a column, hiding it and showing a field. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { type StudioProject, updateSpec } from '../project';
import type { ColumnMeta } from '../project-format/types';
import {
  moveColumn,
  type TableField,
  tableFields,
  withColumnHidden,
  withColumnShown,
} from '../table/columns';
import { hasTotalSettings } from '../table/total-selection';
import { callInput, defineOperation, readNumber, readString } from './define';
import {
  type ColumnTarget,
  type ColumnTargetInput,
  columnHeading,
  findColumnIndex,
  readColumnTarget,
  requireShownField,
  requireTable,
  shownColumnIndexes,
  tableOperation,
} from './table-target';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/** A column target and the position in `columns` it moves to. */
interface MoveRequest {
  target: ColumnTarget;
  to: number;
}

/** @throws {OperationInputError} When `to` is not a whole number from 0. */
function readMove(input: unknown): MoveRequest {
  const target = readColumnTarget(input);
  const to = readNumber(input, 'to');
  if (!Number.isSafeInteger(to) || to < 0)
    throw new OperationInputError('“to” must be a whole number starting at 0.');
  return { target, to };
}

/**
 * `spec` with the targeted column moved to `to`; `spec` itself for a move to its own position.
 * @throws {OperationInputError} When `to` is past the last column.
 */
function withColumnMoved(spec: TableSpec, { target, to }: MoveRequest): TableSpec {
  const from = findColumnIndex(spec, target);
  const last = spec.columns.length - 1;
  if (to > last) throw new OperationInputError(`“to” must be a column position from 0 to ${last}.`);
  return moveColumn(spec, from, to);
}

/**
 * The index of the targeted column, checked against the table's own rules for hiding it.
 * @throws {OperationRefusedError} When it is the only column, or the only column of the default sort.
 */
function hideableColumnIndex(spec: TableSpec, target: ColumnTarget): number {
  const index = findColumnIndex(spec, target);
  if (spec.columns.length === 1)
    throw new OperationRefusedError('A table needs at least one column.');
  const field = target.ref.field;
  if (spec.sort?.column === field && shownColumnIndexes(spec, field).length === 1) {
    const sorted = requireShownField(spec, field);
    throw new OperationRefusedError(
      `The table is sorted by ${sorted.label || sorted.key}. Choose another default sort first.`,
    );
  }
  return index;
}

/** The project with the targeted column out of the table and its settings kept in `columns`. */
function hideColumn(project: StudioProject, target: ColumnTarget): StudioProject {
  const spec = requireTable(project);
  const hidden = withColumnHidden(spec, hideableColumnIndex(spec, target));
  const field = target.ref.field;
  const meta: ColumnMeta = { ...project.columns?.[field], tableColumn: hidden.stored };
  return { ...updateSpec(project, hidden.spec), columns: { ...project.columns, [field]: meta } };
}

/**
 * The list row for a field the table does not show yet.
 * @throws {OperationRefusedError} When the data has no such field, or a column already shows it.
 */
function hiddenField(project: StudioProject, field: string): TableField {
  const row = tableFields(requireTable(project), project.columns).find(
    (candidate) => candidate.field === field,
  );
  if (!row) throw new OperationRefusedError(`There is no ${field} field in the data.`);
  if (row.index !== null) throw new OperationRefusedError(`${row.heading} is already shown.`);
  return row;
}

/** `columns` without `field`'s kept table settings; an entry left with nothing else is removed. */
function withoutStoredColumn(
  columns: Readonly<Record<string, ColumnMeta>>,
  field: string,
): Record<string, ColumnMeta> {
  const { [field]: entry, ...others } = columns;
  if (!entry) return others;
  const { tableColumn: _stored, ...rest } = entry;
  return Object.keys(rest).length === 0 ? others : { ...others, [field]: rest };
}

/** The project with a column for `field` appended, restoring its kept settings when it has them. */
function showColumn(project: StudioProject, field: string): StudioProject {
  hiddenField(project, field);
  const spec = requireTable(project);
  const shown = updateSpec(
    project,
    withColumnShown(spec, field, project.columns?.[field]?.tableColumn, hasTotalSettings(project)),
  );
  if (!project.columns) return shown;
  return { ...shown, columns: withoutStoredColumn(project.columns, field) };
}

/** `tableColumn.move`, `tableColumn.hide` and `table.showColumn`, in registry order. */
export const tableColumnOrderOperations = [
  tableOperation({
    name: 'tableColumn.move',
    callInput: callInput<ColumnTargetInput & { to: number }>(),
    parse: readMove,
    label: ({ target, to }, spec) =>
      `Move the ${columnHeading(spec, target)} column to position ${to + 1}`,
    edit: withColumnMoved,
  }),
  defineOperation({
    name: 'tableColumn.hide',
    callInput: callInput<ColumnTargetInput>(),
    parse: readColumnTarget,
    label: (target, project) => `Hide the ${columnHeading(requireTable(project), target)} column`,
    run: hideColumn,
  }),
  defineOperation({
    name: 'table.showColumn',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field, project) => `Show the ${hiddenField(project, field).heading} column`,
    run: showColumn,
  }),
] as const satisfies readonly AnyOperationDef[];
