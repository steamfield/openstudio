/**
 * One source column's header in the Data grid. Today it shows the column name and the
 * "Type of <column>" select; lane 2/a replaces that with the type icon, the format label, three
 * sample values and the column menu button, "<column> column, <format label>. Open column menu".
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { FieldType } from '../../core/document';
import type { OperationCall } from '../../core/operations/types';
import type { ColumnFormat } from '../../core/reading/types';
import { Select } from '../../ui';
import { TYPE_OPTIONS } from './grid';

/** Props for {@link ColumnHeader}. */
export interface ColumnHeaderProps {
  /** The column's name in the source, which is also its heading. */
  column: string;
  /** The column's field type. */
  type: FieldType;
  /** The column's stored reading format (`project.columns[column].format`); absent for today's strict reading. */
  format?: ColumnFormat;
  /** Every source row, in source order, so the header can find sample values and what a text column nearly reads as. */
  rows: readonly DataRow[];
  /**
   * Applies one operation, such as `data.setColumnType`, as one undo step; false when it is
   * refused, and the notice row says why.
   */
  onApply(call: OperationCall): boolean;
}

/**
 * The header cell's contents for `column`, rendered inside the grid's column header cell.
 * @throws Never.
 */
export function ColumnHeader({ column, type, onApply }: ColumnHeaderProps): JSX.Element {
  return (
    <div className="grid gap-1">
      <span className="type-label-strong max-w-48 truncate" title={column}>
        {column}
      </span>
      <Select
        label={`Type of ${column}`}
        options={TYPE_OPTIONS}
        value={type}
        onChange={(next) => onApply({ name: 'data.setColumnType', input: { column, type: next } })}
      />
    </div>
  );
}
