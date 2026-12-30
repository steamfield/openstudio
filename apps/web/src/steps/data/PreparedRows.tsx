import type { DataRow } from '@opendata-ai/openchart-core';
import { visibleFields } from '@openstudio/core/composition';
import { counted } from '@openstudio/core/geography/wording';
import { type JSX, useCallback, useMemo } from 'react';
import type { SupportedSpec } from '../../editor/canvas/Preview';
import { DataTable, type DataTableColumn } from '../../ui';

/** Props for {@link PreparedRows}. */
export interface PreparedRowsProps {
  /** The current visualization, whose rows are the prepared rows. */
  spec: SupportedSpec;
}

/** A column holds numbers when its first present value is one. */
function isNumeric(rows: readonly DataRow[], key: string): boolean {
  const value = rows.find((row) => row[key] !== undefined && row[key] !== null)?.[key];
  return typeof value === 'number';
}

function shown(row: DataRow, column: DataTableColumn): string {
  return String(row[column.id] ?? '—');
}

/** Every prepared row, read-only, with one column order across sparse or reordered rows. */
export function PreparedRows({ spec }: PreparedRowsProps): JSX.Element {
  const identity = !('type' in spec)
    ? spec.encoding.key?.field
    : spec.type === 'table'
      ? spec.rowKey
      : undefined;
  const columns = useMemo(
    () =>
      visibleFields(spec).map((key) => ({
        id: key,
        label: key,
        numeric: isNumeric(spec.data, key),
      })),
    [spec],
  );

  const rowId = useCallback(
    (row: (typeof spec.data)[number], index: number) =>
      `${String(identity ? row[identity] : 'row')}:${index}`,
    [identity],
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-4">
      <p className="type-caption text-muted">
        {counted(spec.data.length, 'prepared row')}. Edit Source data to change values.
      </p>
      <DataTable
        aria-label="Prepared data"
        columns={columns}
        rows={spec.data}
        rowId={rowId}
        cell={shown}
      />
    </div>
  );
}
