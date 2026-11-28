import { type Dispatch, type RefObject, useEffect, useState } from 'react';
import { recordFor } from '../charts/chart-record';
import { parseProject, type StudioProject, serializeProject } from '../core/project';
import type { ChartStore } from '../store/types';
import { messageOf } from './errors';
import type { EditorRoute } from './routes';
import type { EditorAction, EditorState } from './state';

/**
 * The editor's side effects on mount and on change: route memory, chart
 * restore, autosave and the undo keys. The provider runs them in that order.
 */

/** How long autosave waits after an edit before it writes the chart. */
export const AUTOSAVE_DELAY_MS = 350;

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

/** Records each Visualize tab the route opens, so the step link can return to it. */
export function useRouteMemory(route: EditorRoute, dispatch: Dispatch<EditorAction>): void {
  useEffect(() => dispatch({ type: 'routeChanged', route }), [route, dispatch]);
}

/** Opens the chart for the scaffold until the editor owns a ChartSession. */
export function useChartRestore(
  store: ChartStore,
  chartId: string,
  restoreDraft: boolean,
  dispatch: Dispatch<EditorAction>,
): boolean {
  const [ready, setReady] = useState(!restoreDraft);
  useEffect(() => {
    if (!restoreDraft) return;
    let active = true;
    void store
      .get(chartId)
      .then((record) => {
        if (!active) return;
        if (!record || record.meta.status !== 'ok' || record.meta.deletedAt !== undefined) {
          location.replace('#/');
          return;
        }
        const project = parseProject(record.body);
        dispatch({ type: 'chartOpened', project, revision: record.meta.revision });
        setReady(true);
      })
      .catch(() => {
        if (active) location.replace('#/');
      });
    return () => {
      active = false;
    };
  }, [store, chartId, restoreDraft, dispatch]);
  return ready;
}

/**
 * Saves each new present once an edit has armed autosave: after a short delay,
 * or at once when the page is hidden or unloaded first.
 */
export function useAutosave(
  present: StudioProject,
  store: ChartStore,
  chartId: string | null,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
): void {
  useEffect(() => {
    // Arming lives in the latest state, not in this effect's dependencies, so an
    // arm without a new present never saves.
    if (chartId === null || !latestState.current.autosaveArmed) return;
    dispatch({ type: 'saveScheduled' });
    const save = async () => {
      try {
        const previous = await store.get(chartId);
        if (!previous || previous.meta.status !== 'ok' || previous.meta.deletedAt !== undefined)
          return;
        await store.put({
          meta: recordFor(present, previous.meta, Date.now()),
          body: serializeProject(present),
        });
        dispatch({ type: 'saveSucceeded' });
      } catch (error) {
        console.error(error);
        dispatch({ type: 'saveFailed', kind: 'failed', message: messageOf(error) });
      }
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') void save();
    };
    const timer = setTimeout(save, AUTOSAVE_DELAY_MS);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', saveWhenHidden);
    };
  }, [present, store, chartId, latestState, dispatch]);
}

/**
 * Undoes on Cmd/Ctrl+Z and redoes with Shift, except while typing in a text
 * field or while a dialog is open, whose contents would no longer match the
 * document behind it (the JSON dialog would re-apply its pre-undo text).
 */
export function useUndoKeys(
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
): void {
  useEffect(() => {
    const undoOnShortcut = (event: KeyboardEvent) => {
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
