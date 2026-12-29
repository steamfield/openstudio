/**
 * Editing one Data grid cell: opening it, committing or rejecting its text, and keeping text
 * whose cell changed, or whose grid closed, where the author can still read it.
 */

import { CellReadError } from '@openstudio/core/errors';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { sourceIdentityField } from '@openstudio/core/project';
import { columnRequiresTypedValues } from '@openstudio/core/reading/column-usage';
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CommandDeps } from '../../../editor/commands/commands';
import { reportOperationFailure } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { isEditable, shownText, sourceGridColumns } from '../grid';
import { type CellDraft, draftContinues, hasUnsavedText } from './cell-draft';
import type { GridEditing } from './GridCell';
import type { DataGridProps } from './types';
import { useLatest } from './useGridSelection';

/** State mirrored in a ref written at once, for handlers that run before the next render. */
function useImmediateState<T>(initial: T): [T, RefObject<T>, (next: T) => void] {
  const [value, setValue] = useState(initial);
  const current = useRef(initial);
  const set = useCallback((next: T) => {
    current.current = next;
    setValue(next);
  }, []);
  return [value, current, set];
}

/** Whether the open chart still holds the draft's cell, even before the grid has rendered it. */
function isCurrent(draft: CellDraft, commandDeps: CommandDeps): boolean {
  const project = commandDeps.getState().history.present;
  return draftContinues(draft, {
    rows: project.source,
    rowKey: sourceIdentityField(project) ?? '',
    columns: sourceGridColumns(project),
  });
}

/** The draft with the reason its text was refused, and whether reading it as text would help. */
function rejected(draft: CellDraft, reason: string, commandDeps: CommandDeps): CellDraft {
  const { column, text } = draft;
  const required = columnRequiresTypedValues(commandDeps.getState().history.present, column.key);
  const noun = column.type === 'number' ? 'numbers' : 'dates';
  return {
    ...draft,
    error: required
      ? `“${text}” isn't a ${column.type}. ${column.label} is plotted as ${noun}, so enter a ${column.type}.`
      : reason,
    canReadAsText: !required,
  };
}

/** Keeps the text outside the grid so a chart reload cannot discard it with the old row. */
function keepDraft(edit: CellDraft | null, deps: CommandDeps): void {
  if (!edit || !hasUnsavedText(edit)) return;
  const state = deps.getState();
  let body =
    'The data changed during the edit. Find the cell in the current data and enter the value again.';
  if (state.access === 'viewer')
    body = 'Another tab took over this chart. Take over editing to enter the value again.';
  else if (state.cellDraftNotice)
    body = 'Find the cells in the current data and enter the values again.';
  else if (isCurrent(edit, deps)) body = `Go back to Data and edit row ${edit.row + 1} again.`;
  deps.dispatch({
    type: 'cellDraftKept',
    message: `“${edit.text}” in ${edit.column.label} wasn't saved.`,
    body,
  });
}

/** Asks before the page closes while `draft` holds text that no autosave has seen. */
function useUnloadGuard(draft: RefObject<CellDraft | null>): void {
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (draft.current && hasUnsavedText(draft.current)) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [draft]);
}

/**
 * Hides a stale editor during render, before its text could appear on another cell.
 * Moving focus outside the grid also protects the new row from subsequent keystrokes.
 */
function useCellDraft(props: DataGridProps, leaveGrid: () => void) {
  const { commandDeps } = useEditor();
  const [opened, draft, setDraft] = useImmediateState<CellDraft | null>(null);
  const editing = opened && draftContinues(opened, props) ? opened : null;
  const expire = useCallback(() => {
    keepDraft(draft.current, commandDeps);
    setDraft(null);
    leaveGrid();
  }, [draft, setDraft, commandDeps, leaveGrid]);
  const isStale = opened !== null && editing === null;
  useLayoutEffect(() => {
    if (isStale) expire();
  }, [isStale, expire]);
  useLayoutEffect(() => () => keepDraft(draft.current, commandDeps), [draft, commandDeps]);
  useUnloadGuard(draft);
  return { editing, draft, setDraft, expire };
}

/**
 * Opens a cell editor with optional typed text. When its cell changes, `leaveGrid` moves focus
 * outside the cells so typing cannot edit another observation.
 * @throws Never.
 */
export function useCellEditing(props: DataGridProps, leaveGrid: () => void) {
  const latest = useLatest(props);
  const { commandDeps } = useEditor();
  const { editing, draft, setDraft, expire } = useCellDraft(props, leaveGrid);
  /** The open draft when it may still be written; a stale one is closed and kept instead. */
  const writable = useCallback((): CellDraft | null => {
    if (draft.current && isCurrent(draft.current, commandDeps)) return draft.current;
    if (draft.current) expire();
    return null;
  }, [draft, commandDeps, expire]);
  const commit = useCallback((): boolean => {
    const edit = writable();
    if (!edit || !hasUnsavedText(edit)) {
      setDraft(null);
      return true;
    }
    const call: TypedOperationCall = {
      name: 'data.setCells',
      input: { start: { row: edit.row, column: edit.column.key }, cells: [[edit.text]] },
    };
    const result = latest.current.onApplyResult(call);
    if (!result.ok && result.cause instanceof CellReadError) {
      setDraft(rejected(edit, result.message, commandDeps));
      return false;
    }
    if (!result.ok) {
      reportOperationFailure(commandDeps, call, result);
      // A repeat fix or a layout reset already holds the edit and can apply it in one step.
      const { notice } = commandDeps.getState();
      if (!notice?.repeats?.retry && !notice?.socialLoss) keepDraft(edit, commandDeps);
    }
    setDraft(null);
    return true;
  }, [latest, commandDeps, writable, setDraft]);
  const readAsText = useCallback((): boolean => {
    const edit = writable();
    if (!edit) return true;
    const { row, column, text } = edit;
    const result = latest.current.onApplyBatch(
      [
        { name: 'data.setColumnType', input: { column: column.key, type: 'text' } },
        { name: 'data.setCells', input: { start: { row, column: column.key }, cells: [[text]] } },
      ],
      `Read ${column.label} as text and edit row ${row + 1}`,
    );
    setDraft(result.ok ? null : { ...edit, error: result.message, canReadAsText: false });
    return result.ok;
  }, [latest, writable, setDraft]);
  const type = useCallback(
    (text: string) => {
      // Only the ref follows each key, so typing does not render every cell in the grid.
      if (draft.current) draft.current = { ...draft.current, text };
    },
    [draft],
  );
  const typed = useCallback(() => draft.current?.text ?? '', [draft]);
  const cancel = useCallback(() => setDraft(null), [setDraft]);
  const open = useCallback(
    (cell: HTMLElement, text?: string): boolean => {
      if (draft.current?.error) return false;
      const { rows, rowKey, columns } = latest.current;
      const row = Number(cell.dataset.row);
      const column = columns.find(({ key }) => key === cell.dataset.column);
      const original = rows[row];
      if (!column || !original || !isEditable(original, column)) return false;
      setDraft({ row, column, rowKey, original, text: text ?? shownText(original, column) });
      return true;
    },
    [latest, draft, setDraft],
  );
  const context = useMemo<GridEditing>(
    () => ({ editing, typed, type, commit, cancel, readAsText }),
    [editing, typed, type, commit, cancel, readAsText],
  );
  return { context, open };
}
