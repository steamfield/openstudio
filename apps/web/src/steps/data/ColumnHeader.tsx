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
import { CellReadError } from '@openstudio/core/errors';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationResult } from '@openstudio/core/operations/types';
import { cellText, columnFormat } from '@openstudio/core/reading/cells';
import { columnSummary } from '@openstudio/core/reading/column-summary';
import { readColumn } from '@openstudio/core/reading/detect';
import { formatLabel } from '@openstudio/core/reading/format-label';
import type { ColumnFormat, ColumnReading } from '@openstudio/core/reading/types';
import { type JSX, useId, useMemo, useRef, useState } from 'react';
import { Popover } from 'react-aria-components';
import { reportOperationFailure } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { Badge, Button, HoverCard, Icon, type IconName } from '../../ui';
import { ColumnMenu } from './ColumnMenu';
import { ColumnReadingRefusal } from './ColumnNotices';
import type { GridColumn } from './grid/types';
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
  /** The column's saved format, if any. */
  format: ColumnFormat | undefined;
  /** The source rows the header reads the column from. */
  rows: readonly DataRow[];
  /** Whether the project hides the column from the chart and readers; the grid sizes its header row from the same value. */
  hidden: boolean;
  /**
   * Applies one operation, such as `data.setColumnType`, as one undo step, returning its
   * result for a refusal beside the header.
   */
  onApply(call: TypedOperationCall): OperationResult;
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

/** Readings by rows, then by column, type and format, so the grid's row-height check and the visible headers read a column once. */
const readings = new WeakMap<readonly DataRow[], Map<string, HeaderReading>>();

/**
 * Reads `column` from every row for its header: the format, the values as written, the reading,
 * the first values, the summary and the format label. Cached for the same rows.
 * @throws Never.
 */
export function readHeader(
  rows: readonly DataRow[],
  column: string,
  type: FieldType,
  format: ColumnFormat | undefined,
): HeaderReading {
  let byColumn = readings.get(rows);
  if (!byColumn) {
    byColumn = new Map();
    readings.set(rows, byColumn);
  }
  const key = JSON.stringify([column, type, format]);
  const cached = byColumn.get(key);
  if (cached) return cached;
  const current = columnFormat(type, format);
  const texts = rows.map((row) => cellText(row[column], current));
  const samples = texts.filter((text) => text !== '').slice(0, SAMPLE_COUNT);
  const summary = columnSummary(
    type,
    rows.map((row) => row[column]),
    texts,
  );
  const reading = readColumn(column, texts);
  const header = {
    current,
    texts,
    reading,
    samples,
    summary,
    label: headerLabel(type, current, reading),
  };
  byColumn.set(key, header);
  return header;
}

/**
 * Whether a header shows a line under its button: a format label beyond the plain type, or the
 * Hidden marker. The grid makes its header row taller when any column does. Only a text column
 * can name a near miss, so only a text column is read from its rows; a wide grid of numbers
 * decides without reading any.
 */
export function hasSubline(
  rows: readonly DataRow[],
  { key, type, format, hidden }: Pick<GridColumn, 'key' | 'type' | 'format' | 'hidden'>,
): boolean {
  if (hidden) return true;
  const label =
    type === 'text'
      ? readHeader(rows, key, type, format).label
      : formatLabel(columnFormat(type, format), type, undefined);
  return label !== PLAIN_LABELS[type];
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
  hidden,
  onApply,
}: ColumnHeaderProps): JSX.Element {
  const { current, texts, reading, samples, summary, label } = useMemo(
    () => readHeader(rows, column, type, format),
    [rows, column, type, format],
  );
  const { commandDeps } = useEditor();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const [renaming, setRenaming] = useState(false);
  const [attempt, setFailure] = useState<{
    rows: readonly DataRow[];
    call: Extract<TypedOperationCall, { name: 'data.setColumnType' }>;
  } | null>(null);
  if (attempt && attempt.rows !== rows) setFailure(null);
  const failure = attempt?.rows === rows ? attempt : null;
  function apply(call: TypedOperationCall): boolean {
    const result = onApply(call);
    if (!result.ok && result.cause instanceof CellReadError && call.name === 'data.setColumnType')
      setFailure({ call, rows });
    else {
      setFailure(null);
      if (!result.ok) reportOperationFailure(commandDeps, call, result);
    }
    return result.ok;
  }
  const trigger = (
    <HoverCard
      content={<HeaderCard label={label} summary={summary} samples={samples} type={type} />}
    >
      <Button
        ref={triggerRef}
        aria-describedby={failure ? errorId : undefined}
        variant="ghost"
        aria-label={`${column} column, ${label}. Open column menu`}
      >
        <Icon name={TYPE_ICONS[type]} />
        <span className="type-label-strong max-w-48 truncate">{column}</span>
      </Button>
    </HoverCard>
  );
  return (
    <div className="relative grid min-w-0 grid-cols-1 gap-1">
      <div
        className={
          type === 'number' ? 'flex min-w-0 justify-end *:min-w-0' : 'flex min-w-0 *:min-w-0'
        }
      >
        <ColumnMenu
          column={column}
          type={type}
          current={current}
          texts={texts}
          reading={reading}
          trigger={trigger}
          hidden={hidden}
          onRename={() => setRenaming(true)}
          onApply={apply}
        />
      </div>
      {failure && (
        <Popover
          triggerRef={triggerRef}
          isOpen
          isNonModal
          placement="bottom start"
          shouldCloseOnInteractOutside={() => false}
          className="z-20 w-80 overlay-frame px-3 text-left"
        >
          <section id={errorId} aria-label={`${column} column error`}>
            <ColumnReadingRefusal
              column={column}
              texts={texts}
              format={columnFormat(failure.call.input.type, failure.call.input.format)}
              onDismiss={() => setFailure(null)}
              onRead={() =>
                apply({ ...failure.call, input: { ...failure.call.input, unreadable: 'empty' } })
              }
            />
          </section>
        </Popover>
      )}
      <RenameColumnDialog column={column} isOpen={renaming} onClose={() => setRenaming(false)} />
      {hasSubline(rows, { key: column, type, format, hidden }) && (
        <div
          className={
            type === 'number'
              ? 'flex min-h-4 items-center justify-end gap-2 px-3'
              : 'flex min-h-4 items-center gap-2 px-3'
          }
        >
          {label !== PLAIN_LABELS[type] && (
            <span className="type-caption truncate text-muted" title={label}>
              {label}
            </span>
          )}
          {hidden && <Badge>Hidden</Badge>}
        </div>
      )}
    </div>
  );
}
