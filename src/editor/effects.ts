/** Opens charts, saves edits, and tracks editor navigation and keyboard shortcuts. */

import {
  type Dispatch,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type ChartSession,
  createChartSession,
  openChart,
  type SaveResult,
} from '../charts/chart-session';
import type { StudioProject } from '../core/project';
import type { ChartStore } from '../store/types';
import { messageOf } from './errors';
import { type EditorRoute, parseAppRoute } from './routes';
import type { ChartAccess, EditorAction, EditorState } from './state';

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

/** Opens the library with a notice saved on its history entry. */
export function openLibrary(
  notice: { message: string; undoChartId?: string },
  replace = false,
): void {
  if (replace) location.replace('#/');
  else location.hash = '#/';
  history.replaceState(notice, '');
}

/** Opens the routed chart and provides a fresh session when the author reloads it. */
export function useOpenChart(
  store: ChartStore,
  chartId: string,
  restoreDraft: boolean,
  unavailableReason: string | null,
  dispatch: Dispatch<EditorAction>,
) {
  const [session, setSession] = useState<ChartSession | null>(null);
  const opening = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (!restoreDraft) return;
    opening.current?.abort();
    const controller = new AbortController();
    opening.current = controller;
    const isCurrent = () => {
      const route = parseAppRoute(location.hash);
      return !controller.signal.aborted && route.name === 'chart' && route.id === chartId;
    };
    setSession(null);
    try {
      const opened = await openChart(store, chartId);
      if (!isCurrent()) return;
      if (opened.status !== 'ready') {
        const message =
          opened.status === 'missing' ? 'That chart is not in this browser.' : opened.reason;
        openLibrary({ message }, true);
        return;
      }
      dispatch({
        type: 'chartOpened',
        project: opened.project,
        revision: opened.revision,
        unavailableReason,
      });
      setSession(createChartSession(store, opened));
    } catch (error) {
      if (!isCurrent()) return;
      console.error('Could not open the chart.', error);
      openLibrary({ message: `This browser could not open the chart. ${messageOf(error)}` }, true);
    }
  }, [store, chartId, restoreDraft, unavailableReason, dispatch]);
  useEffect(() => {
    void reload();
    return () => opening.current?.abort();
  }, [reload]);
  return { session, reload };
}

function reportSave(dispatch: Dispatch<EditorAction>, saved: SaveResult): void {
  if (saved.status === 'saved') dispatch({ type: 'saveSucceeded' });
  else if (saved.status === 'conflict')
    dispatch({ type: 'saveConflicted', current: saved.current });
  else dispatch({ type: 'saveFailed', kind: saved.status, message: saved.message });
}

interface SaveAttempt {
  session: ChartSession;
  project: StudioProject;
  completion: Promise<boolean>;
}

function useChartSave(
  session: ChartSession | null,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
) {
  const currentSession = useRef<ChartSession | null>(null);
  const savedProject = useRef<StudioProject | null>(null);
  const writing = useRef<SaveAttempt | null>(null);
  useLayoutEffect(() => {
    currentSession.current = session;
    savedProject.current = latestState.current.history.present;
    writing.current = null;
    return () => {
      currentSession.current = null;
    };
  }, [session, latestState]);

  const write = useCallback(
    async (overwrite = false) => {
      if (!session || latestState.current.access !== 'owner') return false;
      const project = latestState.current.history.present;
      const previous = writing.current;
      if (!overwrite && previous?.session === session && previous.project === project)
        return previous.completion;

      if (currentSession.current === session) dispatch({ type: 'saveScheduled' });
      const completion = (overwrite ? session.overwrite(project) : session.save(project)).then(
        (saved) => {
          const latest = writing.current?.completion === completion;
          if (latest) writing.current = null;
          if (currentSession.current === session) {
            if (saved.status !== 'saved') reportSave(dispatch, saved);
            else if (latest) {
              savedProject.current = project;
              if (latestState.current.history.present === project) reportSave(dispatch, saved);
            }
          }
          return saved.status === 'saved';
        },
      );
      writing.current = { session, project, completion };
      return completion;
    },
    [session, latestState, dispatch],
  );
  const hasUnsavedEdits = useCallback(
    () =>
      currentSession.current !== null &&
      (writing.current !== null || savedProject.current !== latestState.current.history.present),
    [latestState],
  );
  const pendingWrite = useCallback(() => writing.current?.completion ?? null, []);
  return { write, hasUnsavedEdits, pendingWrite };
}

/** Saves edits after a short delay or immediately when the editor needs to flush. */
export function useAutosave(
  present: StudioProject,
  session: ChartSession | null,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
  access: ChartAccess,
) {
  const { write, hasUnsavedEdits, pendingWrite } = useChartSave(session, latestState, dispatch);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const save = useCallback(
    (overwrite = false) => {
      cancel();
      return write(overwrite);
    },
    [cancel, write],
  );

  useEffect(() => {
    // A viewer schedules nothing; write() refuses too, for saves the flush paths start.
    if (!session || !latestState.current.autosaveArmed || access !== 'owner') return;
    dispatch({ type: 'saveScheduled' });
    const flush = () => {
      if (timer.current === scheduled && latestState.current.history.present === present)
        void save();
    };
    const saveUnsaved = () => {
      if (hasUnsavedEdits()) void save();
    };
    const whenHidden = () => {
      if (document.visibilityState === 'hidden') saveUnsaved();
    };
    const scheduled = setTimeout(flush, AUTOSAVE_DELAY_MS);
    timer.current = scheduled;
    window.addEventListener('pagehide', saveUnsaved);
    document.addEventListener('visibilitychange', whenHidden);
    return () => {
      const next = parseAppRoute(location.hash);
      if (next.name !== 'chart' || next.id !== session.id) flush();
      if (timer.current === scheduled) timer.current = null;
      clearTimeout(scheduled);
      window.removeEventListener('pagehide', saveUnsaved);
      document.removeEventListener('visibilitychange', whenHidden);
    };
  }, [present, session, latestState, dispatch, save, hasUnsavedEdits, access]);

  const flush = useCallback(async () => {
    // The document menu can commit a typed title just before invoking a chart action.
    await Promise.resolve();
    return !hasUnsavedEdits() || save();
  }, [hasUnsavedEdits, save]);
  // Run when the lock is lost: no save may follow, so report whether edits were dropped.
  const stop = useCallback(() => {
    cancel();
    return hasUnsavedEdits();
  }, [cancel, hasUnsavedEdits]);
  return { save, flush, stop, pendingWrite };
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
