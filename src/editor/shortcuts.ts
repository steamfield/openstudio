/** The editor's keyboard shortcuts: Cmd/Ctrl+Z undo and Shift+Cmd/Ctrl+Z redo. */

import { type Dispatch, type RefObject, useEffect } from 'react';
import type { EditorAction, EditorState } from './state/state';

/** The elements where Cmd/Ctrl+Z edits text rather than the document. */
export const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable=true]';

/** Whether a key event came from a place where Cmd/Ctrl+Z edits text instead of the document. */
export function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TEXT_ENTRY_SELECTOR) !== null;
}

/** Whether a key event came from inside a dialog or popover. */
function isInDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[role=dialog]') !== null;
}

/**
 * Undoes on Cmd/Ctrl+Z and redoes with Shift, except while in viewer mode,
 * typing in a text field or while a dialog is open, whose contents would no
 * longer match the document behind it (the JSON dialog would re-apply its
 * pre-undo text).
 */
export function useUndoKeys(
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
): void {
  useEffect(() => {
    const undoOnShortcut = (event: KeyboardEvent) => {
      if (latestState.current.access !== 'owner') return;
      if (isTextEntry(event.target)) return;
      if (latestState.current.dialog !== null || isInDialog(event.target)) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      dispatch({ type: event.shiftKey ? 'redone' : 'undone' });
    };
    window.addEventListener('keydown', undoOnShortcut);
    return () => window.removeEventListener('keydown', undoOnShortcut);
  }, [latestState, dispatch]);
}
