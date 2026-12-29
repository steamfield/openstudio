/**
 * Editing one Data grid cell: opening it, committing or rejecting its text, and keeping text
 * whose cell changed, or whose grid closed, where the author can still read it.
 */

import { CellReadError } from '@openstudio/core/errors';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { sourceIdentityField } from '@openstudio/core/project';
import { columnRequiresTypedValues } from '@openstudio/core/reading/column-usage';
import {
  createElement,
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
import { Notice } from '../../../ui';
import { isEditable, shownText, sourceGridColumns } from '../grid';
import {
  type CellDraft,
  CHANGED_DATA_BODY,
  draftContinues,
  hasUnsavedText,
  unsavedDraftsTitle,
} from './cell-draft';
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

/** Warns in the editor's notice row about text the closing grid was still showing. */
function reportClosedDrafts(
  kept: readonly CellDraft[],
  open: CellDraft | null,
  commandDeps: CommandDeps,
): void {
  const unsaved = open && hasUnsavedText(open) ? [...kept, open] : kept;
  if (unsaved.length === 0) return;
  const canReturn = open && kept.length === 0 && isCurrent(open, commandDeps);
  commandDeps.dispatch({
    type: 'noticeShown',
    tone: 'warning',
    message: unsavedDraftsTitle(unsaved),
    body: canReturn ? `Go back to Data and edit row ${open.row + 1} again.` : CHANGED_DATA_BODY,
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
 * The open cell's draft, and the drafts whose cell changed under them. A draft that no longer
 * continues is hidden in the render that finds out, so its text never appears over another cell.
 * `expire` closes the draft and calls `leaveGrid`, so further typing edits nothing.
 */
function useCellDraft(props: DataGridProps, leaveGrid: () => void) {
  const { commandDeps } = useEditor();
  const [opened, draft, setDraft] = useImmediateState<CellDraft | null>(null);
  const [kept, keptNow, setKept] = useImmediateState<readonly CellDraft[]>([]);
  const editing = opened && draftContinues(opened, props) ? opened : null;
  const expire = useCallback(() => {
    const stale = draft.current;
    if (stale && hasUnsavedText(stale)) setKept([...keptNow.current, stale]);
    setDraft(null);
    leaveGrid();
  }, [draft, setDraft, keptNow, setKept, leaveGrid]);
  const isStale = opened !== null && editing === null;
  useLayoutEffect(() => {
    if (isStale) expire();
  }, [isStale, expire]);
  useLayoutEffect(
    () => () => reportClosedDrafts(keptNow.current, draft.current, commandDeps),
    [keptNow, draft, commandDeps],
  );
  useUnloadGuard(draft);
  return { editing, draft, setDraft, expire, kept, dismissKept: () => setKept([]) };
}

/**
 * The cell editing context, `open` for the editor on the cell element `cell` with optional typed
 * text, and the notice holding text whose cell changed. `leaveGrid` moves focus off every cell, and
 * keeps one identity.
 * @throws Never.
 */
export function useCellEditing(props: DataGridProps, leaveGrid: () => void) {
  const latest = useLatest(props);
  const { commandDeps } = useEditor();
  const { editing, draft, setDraft, expire, kept, dismissKept } = useCellDraft(props, leaveGrid);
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
    if (!result.ok) reportOperationFailure(commandDeps, call, result);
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
  const notice =
    kept.length > 0
      ? createElement(
          Notice,
          { tone: 'warning', title: unsavedDraftsTitle(kept), onDismiss: dismissKept },
          CHANGED_DATA_BODY,
        )
      : null;
  return { context, open, notice };
}
