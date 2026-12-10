/**
 * The Data grid's shapes: where a cell is, a selected range, the columns it shows, and its
 * props. Addresses are view indexes, so selection math never needs the source. Types only.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { FieldType } from '@openstudio/core/document';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationResult } from '@openstudio/core/operations/types';
import type { ColumnFormat } from '@openstudio/core/reading/types';

/** View indexes: `row` in the rows shown, `column` in the visible columns, both from 0. */
export interface CellAddress {
  row: number;
  column: number;
}

/** Where a selection started and where it ends now; a single cell has anchor equal to focus. */
export interface CellRange {
  anchor: CellAddress;
  focus: CellAddress;
}

/** How many rows and columns the grid shows, for clamping a range to its edges. */
export interface GridSize {
  rows: number;
  columns: number;
}

/** One column the grid shows, in source column order. */
export interface GridColumn {
  /** The source column name, which rows are keyed by. */
  key: string;
  /** The heading the header and the cells' names use; today the same as `key`. */
  label: string;
  type: FieldType;
  /** The stored reading format (`project.columns[key].format`); absent for today's strict reading. */
  format?: ColumnFormat;
  /** `project.columns[key].hidden`: still in the grid, dimmed, but out of the chart. */
  hidden: boolean;
}

/** Props for `DataGrid`. */
export interface DataGridProps {
  /** The source rows in source order; a view row index is a source row index. */
  rows: readonly DataRow[];
  /** The identity field each row's id is read from, or '' when the source has none. */
  rowKey: string;
  /** The columns to show, without identity fields. */
  columns: readonly GridColumn[];
  /** Applies row and clear actions; false when refused (the notice shows why). */
  onApply(call: TypedOperationCall): boolean;
  /** Applies without a window-wide refusal; the grid presents the result beside its control. */
  onApplyResult(call: TypedOperationCall): OperationResult;
  /** Retypes a column and retries the edit together, as one undo step. */
  onApplyBatch(calls: readonly TypedOperationCall[], label: string): OperationResult;
}
