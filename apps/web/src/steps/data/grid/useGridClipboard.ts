/**
 * The Data grid's native `copy` and `paste` handlers: a copy puts the selected range's TSV on the
 * clipboard and a paste writes the pasted block in one `data.setCells` call, both through
 * `clipboard.ts`.
 */

import { CellReadError } from '@openstudio/core/errors';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationResult } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { columnFormat, editFormat, readValue } from '@openstudio/core/reading/cells';
import { columnRequiresTypedValues } from '@openstudio/core/reading/column-usage';
import { type ClipboardEvent, createElement, type RefObject, useCallback, useState } from 'react';
import {
  operationFailureNotice,
  reportOperationFailure,
} from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { isTextEntry } from '../../../shared/text-entry';
import { Button, Notice } from '../../../ui';
import { RevealCellButton } from '../ColumnNotices';
import { cellAddress } from '../grid';
import { pasteCall, rangeText } from './clipboard';
import { bounds, contains } from './selection';
import type { DataGridProps } from './types';
import { type GridRange, useLatest } from './useGridSelection';

/**
 * Copy and paste on a cell: a copy puts the selected range's TSV on the clipboard, and a paste
 * writes the pasted block from the range's top left (or the cell, when it is outside the range)
 * and stops the Data step's own paste listener from opening the import dialog. Text fields keep
 * their own copy and paste.
 * @throws Never.
 */
export function useGridClipboard(props: DataGridProps, { current }: GridRange) {
  const latest: RefObject<DataGridProps> = useLatest(props);
  const { commandDeps } = useEditor();
  const [attempt, setFailure] = useState<PasteFailure | null>(null);
  if (attempt && attempt.rows !== props.rows) setFailure(null);
  const failure = attempt?.rows === props.rows ? attempt : null;
  const onCopy = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const { rows, columns } = latest.current;
      const range = current.current;
      if (isTextEntry(event.target) || !range || !cellAddress(event.target as Element, columns))
        return;
      event.clipboardData.setData('text/plain', rangeText(rows, columns, range));
      event.preventDefault();
    },
    [latest, current],
  );
  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const { rows, columns, onApplyResult } = latest.current;
      const at = cellAddress(event.target as Element, columns);
      const text = event.clipboardData.getData('text/plain');
      if (isTextEntry(event.target) || !at || !text) return;
      event.preventDefault();
      event.stopPropagation();
      const range = current.current;
      const corner =
        range && contains(range, at) ? bounds(range) : { top: at.row, left: at.column };
      const call = pasteCall(text, { row: corner.top, column: corner.left }, rows, columns);
      const result = onApplyResult(call);
      if (!result.ok && !(result.cause instanceof CellReadError)) {
        reportOperationFailure(commandDeps, call, result);
        setFailure(null);
      } else setFailure(result.ok ? null : { call, result, rows });
    },
    [latest, current, commandDeps],
  );
  const notice = failure
    ? pasteRefusal(props, failure, setFailure, commandDeps.getState().history.present)
    : null;
  return { onCopy, onPaste, notice };
}

/** Finds the first unreadable pasted cell in the same row order as data.setCells. */
function unreadCell(
  props: DataGridProps,
  call: TypedOperationCall,
  asText: readonly string[] = [],
) {
  if (call.name !== 'data.setCells') return null;
  const left = props.columns.findIndex(({ key }) => key === call.input.start.column);
  for (const [row, values] of call.input.cells.entries()) {
    for (const [offset, text] of values.entries()) {
      const column = props.columns[left + offset];
      if (
        column &&
        !asText.includes(column.key) &&
        readValue(text, editFormat(text, columnFormat(column.type, column.format))) === undefined
      )
        return { column, row: call.input.start.row + row, text };
    }
  }
  return null;
}

type PasteFailure = {
  rows: DataGridProps['rows'];
  asText?: readonly string[];
  call: TypedOperationCall;
  result: Extract<OperationResult, { ok: false }>;
};

/** A refused paste is local to the grid, with recovery of the entire block as one undo step. */
function pasteRefusal(
  props: DataGridProps,
  failure: PasteFailure,
  setFailure: (failure: PasteFailure | null) => void,
  project: StudioProject,
) {
  const unread =
    failure.result.cause instanceof CellReadError
      ? unreadCell(props, failure.call, failure.asText)
      : null;
  const presentation = operationFailureNotice(failure.result);
  const dismiss = () => setFailure(null);
  if (!unread)
    return createElement(
      Notice,
      { tone: presentation.tone, title: presentation.message, onDismiss: dismiss },
      presentation.body,
    );
  const { column, row, text } = unread;
  const required = columnRequiresTypedValues(project, column.key);
  const noun = column.type === 'number' ? 'numbers' : 'dates';
  const readAsText = () => {
    const asText = [...(failure.asText ?? []), column.key];
    const readings: TypedOperationCall[] = asText.map((column) => ({
      name: 'data.setColumnType',
      input: { column, type: 'text' },
    }));
    const result = props.onApplyBatch(
      [...readings, failure.call],
      `Read ${asText.join(' and ')} as text and paste`,
    );
    setFailure(result.ok ? null : { call: failure.call, result, rows: props.rows, asText });
  };
  return createElement(
    Notice,
    {
      tone: 'warning',
      title: `Paste didn't fit ${column.label}`,
      onDismiss: dismiss,
      actions: createElement(
        'div',
        { className: 'flex gap-2' },
        createElement(RevealCellButton, {
          column: column.key,
          index: row,
          children: 'Show the cell',
        }),
        !required &&
          createElement(Button, { onPress: readAsText, children: `Read ${column.label} as text` }),
      ),
    },
    `“${text}” in row ${row + 1} isn't a ${column.type}.${required ? ` ${column.label} is plotted as ${noun}, so enter a ${column.type}.` : ''}`,
  );
}
