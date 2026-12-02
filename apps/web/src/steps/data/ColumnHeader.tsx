/**
 * One source column's header in the Data grid: the column menu button, named
 * "<column> column, <format label>. Open column menu", with the type icon and the column name,
 * aligned like the column's values. Under it, the format label when it says more than the type
 * (a format or a near miss) and a "Hidden" marker for a column hidden from the chart and readers.
 * Hovering or focusing the button shows a card with the label, a summary of the values and the
 * first three non-empty values as written. It owns the column's rename dialog.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { FieldType } from '@openstudio/core/document';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { cellText, columnFormat } from '@openstudio/core/reading/cells';
import { columnSummary } from '@openstudio/core/reading/column-summary';
import { readColumn } from '@openstudio/core/reading/detect';
import { formatLabel } from '@openstudio/core/reading/format-label';
import type { ColumnFormat, ColumnReading } from '@openstudio/core/reading/types';
import { type JSX, useState } from 'react';
import { Badge, Button, HoverCard, Icon, type IconName } from '../../ui';
import { ColumnMenu } from './ColumnMenu';
import { RenameColumnDialog } from './RenameColumnDialog';

/** What a column's header shows, read once from the column's current values by {@link readHeader}. */
export interface HeaderReading {
  current: ColumnFormat;
  texts: string[];
  reading: ColumnReading;
  samples: string[];
  summary: string[];
  /** The format label: the plain type, a format, or what a text column nearly reads as. */
  label: string;
}

/** Props for {@link ColumnHeader}. */
export interface ColumnHeaderProps {
  /** The column's name in the source, which is also its heading. */
  column: string;
  /** The column's field type. */
  type: FieldType;
  /** The column read from every source row, from {@link readHeader}. */
  header: HeaderReading;
  /** Whether the project hides the column from the chart and readers; the grid sizes its header row from the same value. */
  hidden: boolean;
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

/** The label a column read the plain way gets; the icon already says it, so the header omits it. */
const PLAIN_LABELS: Record<FieldType, string> = { text: 'Text', number: 'Number', date: 'Date' };

/** The hover card: the label, the summary and the first values, numbers in mono and right-aligned. */
function HeaderCard({
  label,
  summary,
  samples,
  type,
}: {
  label: string;
  summary: readonly string[];
  samples: readonly string[];
  type: FieldType;
}): JSX.Element {
  return (
    <>
      <p className="type-label-strong">{label}</p>
      {summary.map((line) => (
        <p key={line} className="text-ink-2">
          {line}
        </p>
      ))}
      <div className="grid gap-1">
        <p className="text-muted">First values</p>
        <ul className={type === 'number' ? 'type-data grid text-right' : 'grid'}>
          {samples.map((sample, index) => (
            // Samples can repeat, so their place is part of the key.
            <li key={`${index}:${sample}`} className="truncate">
              {sample}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** The column's label, read from the current values so a text column's near miss stays current. */
function headerLabel(type: FieldType, format: ColumnFormat, reading: ColumnReading): string {
  const nearMiss = type === 'text' ? reading.nearMiss : undefined;
  return formatLabel(format, type, nearMiss && { ...nearMiss, total: reading.total });
}

/**
 * Reads `column` from every row for its header: the format, the values as written, the reading,
 * the first values, the summary and the format label.
 * @throws Never.
 */
export function readHeader(
  rows: readonly DataRow[],
  column: string,
  type: FieldType,
  format: ColumnFormat | undefined,
): HeaderReading {
  const current = columnFormat(type, format);
  const texts = rows.map((row) => cellText(row[column], current));
  const samples = texts.filter((text) => text !== '').slice(0, SAMPLE_COUNT);
  const summary = columnSummary(
    type,
    rows.map((row) => row[column]),
    texts,
  );
  const reading = readColumn(column, texts);
  return { current, texts, reading, samples, summary, label: headerLabel(type, current, reading) };
}

/**
 * Whether a header shows a line under its button: a format label beyond the plain type, or the
 * Hidden marker. The grid makes its header row taller when any column does.
 */
export function hasSubline(header: HeaderReading, type: FieldType, hidden: boolean): boolean {
  return hidden || header.label !== PLAIN_LABELS[type];
}

/**
 * The header cell's contents for `column`, rendered inside the grid's column header cell.
 * @throws Never.
 */
export function ColumnHeader({
  column,
  type,
  header,
  hidden,
  onApply,
}: ColumnHeaderProps): JSX.Element {
  const { current, texts, reading, samples, summary, label } = header;
  const [renaming, setRenaming] = useState(false);
  const trigger = (
    <HoverCard
      content={<HeaderCard label={label} summary={summary} samples={samples} type={type} />}
    >
      <Button variant="ghost" aria-label={`${column} column, ${label}. Open column menu`}>
        <Icon name={TYPE_ICONS[type]} />
        <span className="type-label-strong max-w-48 truncate">{column}</span>
      </Button>
    </HoverCard>
  );
  return (
    <div className="grid gap-1">
      <div className={type === 'number' ? 'flex justify-end' : 'flex'}>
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
      </div>
      <RenameColumnDialog column={column} isOpen={renaming} onClose={() => setRenaming(false)} />
      {hasSubline(header, type, hidden) && (
        <div
          className={
            type === 'number'
              ? 'flex min-h-4 items-center justify-end gap-2 px-3'
              : 'flex min-h-4 items-center gap-2 px-3'
          }
        >
          {label !== PLAIN_LABELS[type] && <span className="type-caption text-muted">{label}</span>}
          {hidden && <Badge>Hidden</Badge>}
        </div>
      )}
    </div>
  );
}
