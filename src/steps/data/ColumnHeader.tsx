/**
 * One source column's header in the Data grid: the column menu button, named
 * "<column> column, <format label>. Open column menu", with the type icon and the column name,
 * then the format label, a "Hidden" marker for a column hidden from the chart and readers, and
 * the first three non-empty values as written. It owns the column's rename dialog.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { type JSX, useMemo, useState } from 'react';
import type { FieldType } from '../../core/document';
import type { TypedOperationCall } from '../../core/operations/registry';
import { cellText, columnFormat } from '../../core/reading/cells';
import { readColumn } from '../../core/reading/detect';
import { formatLabel } from '../../core/reading/format-label';
import type { ColumnFormat, ColumnReading } from '../../core/reading/types';
import { useEditor } from '../../editor/EditorProvider';
import { Badge, Button, Icon, type IconName } from '../../ui';
import { ColumnMenu } from './ColumnMenu';
import { RenameColumnDialog } from './RenameColumnDialog';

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
  onApply(call: TypedOperationCall): boolean;
}

const TYPE_ICONS: Record<FieldType, IconName> = {
  text: 'text-t',
  number: 'hash',
  date: 'calendar-blank',
};

const SAMPLE_COUNT = 3;

/** The column's label, read from the current values so a text column's near miss stays current. */
function headerLabel(type: FieldType, format: ColumnFormat, reading: ColumnReading): string {
  const nearMiss = type === 'text' ? reading.nearMiss : undefined;
  return formatLabel(format, type, nearMiss && { ...nearMiss, total: reading.total });
}

/** Whether the open project marks `column` hidden, read from the editor's current project. */
function useColumnHidden(column: string): boolean {
  const { state } = useEditor();
  return state.history.present.columns?.[column]?.hidden === true;
}

/**
 * The header cell's contents for `column`, rendered inside the grid's column header cell.
 * @throws Never.
 */
export function ColumnHeader({
  column,
  type,
  format,
  rows,
  onApply,
}: ColumnHeaderProps): JSX.Element {
  const { current, texts, reading } = useMemo(() => {
    const current = columnFormat(type, format);
    const texts = rows.map((row) => cellText(row[column], current));
    return { current, texts, reading: readColumn(column, texts) };
  }, [rows, column, type, format]);
  const hidden = useColumnHidden(column);
  const [renaming, setRenaming] = useState(false);
  const label = headerLabel(type, current, reading);
  const samples = texts.filter((text) => text !== '').slice(0, SAMPLE_COUNT);
  const trigger = (
    <Button variant="ghost" aria-label={`${column} column, ${label}. Open column menu`}>
      <Icon name={TYPE_ICONS[type]} />
      <span className="type-label-strong max-w-48 truncate">{column}</span>
    </Button>
  );
  return (
    <div className="grid gap-1">
      <ColumnMenu
        column={column}
        type={type}
        current={current}
        texts={texts}
        reading={reading}
        trigger={trigger}
        hidden={hidden}
        onRename={() => setRenaming(true)}
        onApply={onApply}
      />
      <RenameColumnDialog column={column} isOpen={renaming} onClose={() => setRenaming(false)} />
      {/* The marker shares the label's line, so the fixed header height still fits. */}
      <div className="flex items-center gap-2 px-3">
        <span className="type-caption text-muted">{label}</span>
        {hidden && <Badge>Hidden</Badge>}
      </div>
      <ul
        className={type === 'number' ? 'type-data grid px-3 text-right' : 'type-caption grid px-3'}
      >
        {samples.map((sample, index) => (
          // Samples can repeat, so their place is part of the key.
          <li key={`${index}:${sample}`} className="truncate text-ink-2">
            {sample}
          </li>
        ))}
      </ul>
    </div>
  );
}
