/**
 * Saves the open chart's edits after a short delay, on demand when the editor
 * flushes, and once more when the author leaves the chart.
 */

import { GeographyLoadError, ImportRefusedError } from '@openstudio/core/errors';
import { attachHistory } from '@openstudio/core/geography/attach';
import { needsGeography } from '@openstudio/core/geography/reference';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { isPendingData } from '@openstudio/core/pending-data';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { chartTitle } from '@openstudio/library/chart-record';
import {
  type Dispatch,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useCellDrafts } from '../app/CellDrafts';
import { installLeaveGuard } from '../app/leave-guard';
import { type AppDownload, type AppNotice, readAppNotice, showAppNotice } from '../app/notices';
import { parseAppRoute } from '../app/routes';
import { guardUnload } from '../app/unload';
import type { ChartSession, SaveResult } from '../charts/chart-session';
import {
  attachOpened,
  ensureGeography,
  loadedGeography,
  onBoundaryRetry,
  onGeographyLoaded,
  recordAttach,
} from '../charts/geography';
import { type AgentChange, onStoreReconnect } from '../charts/library-events';
import { openLibrary } from './open-chart';
import type { ChartAccess, EditorAction, EditorState } from './state/state';

/** How long autosave waits after an edit before it writes the chart. */
export const AUTOSAVE_DELAY_MS = 350;

/** Reports a save outcome without discarding the reason a store stopped. */
function reportSave(
  dispatch: Dispatch<EditorAction>,
  saved: SaveResult,
  session: ChartSession,
): void {
  if (saved.status === 'stopped')
    dispatch({ type: 'saveStopped', signedOut: saved.signedOut === true });
  else if (saved.status === 'saved') dispatch({ type: 'saveSucceeded' });
  else if (saved.status === 'conflict')
    dispatch({ type: 'saveConflicted', current: saved.current, location: session.location });
  else
    dispatch({
      type: 'saveFailed',
      kind: saved.retryable ? 'retryable' : saved.status,
      message: saved.message,
    });
}

/** The project as a download offer, or undefined when it cannot be serialized. */
function heldDownload(project: StudioProject, chartId: string): AppDownload | undefined {
  try {
    return { chartId, name: 'openchart.studio.json', contents: serializeProject(project) };
  } catch (cause) {
    // A project over the size limit has no file to offer; the failed save already logged it.
    if (cause instanceof ImportRefusedError) return undefined;
    console.error('Could not hold the unsaved project for download.', cause);
    return undefined;
  }
}

/** Offers the latest failed save, keeping a concurrent library error or deletion visible. */
function reportUnsavedLeave(project: StudioProject, chartId: string): void {
  const notice: AppNotice = {
    message: `Your latest edits to ${chartTitle(project.spec)} were not saved.`,
    download: heldDownload(project, chartId),
  };
  const onLibrary = parseAppRoute(location.hash).name === 'library';
  const existing = onLibrary && readAppNotice();
  if (onLibrary && !existing) openLibrary(notice, true);
  else if (!existing) showAppNotice(notice);
  else if (notice.download) showAppNotice(notice, existing);
  else if (!existing.message.includes('not saved'))
    showAppNotice({ ...existing, message: `${existing.message} ${notice.message}` });
}

interface SaveAttempt {
  session: ChartSession;
  project: StudioProject;
  assistant: AssistantRecord | null;
  completion: Promise<boolean>;
  overwrite: boolean;
}

interface OutsideReload {
  session: ChartSession;
  project: StudioProject;
  completion: PromiseWithResolvers<boolean>;
  change?: AgentChange;
}

type OutsideReloadListener = (id: string, change: AgentChange, project: StudioProject) => void;
const outsideReloadListeners = new Set<OutsideReloadListener>();

/** Follows only outside changes the editor has committed, never an uncommitted file read. */
export function onOutsideReload(listener: OutsideReloadListener): () => void {
  outsideReloadListeners.add(listener);
  return () => {
    outsideReloadListeners.delete(listener);
  };
}

/**
 * Logs once why `loaded` did not attach to `project`, the open map that still waits for it: the
 * recipe's refusal with its cause, found by attaching the present alone again.
 */
function logAttachFailure(project: StudioProject, loaded: LoadedGeography): void {
  const lookup = (id: string) => (id === loaded.id ? loaded : undefined);
  const { failure } = attachHistory({ past: [], present: project, future: [] }, lookup);
  console.error(`Could not attach the ${loaded.name} boundaries to the open map.`, failure);
}

/** What autosave remembers as saved: the snapshot, and the write in flight with its project. */
interface SavedRefs {
  project: RefObject<StudioProject | null>;
  writing: RefObject<{ project: StudioProject } | null>;
}

/**
 * Attaches `loaded` to the open chart's whole history through `boundariesAttached`, which is no
 * edit. Attached and unattached save the same text, so the saved snapshot and a write in flight
 * of the pre-attach present move to the attached present: autosave writes nothing because of
 * the attach and a write that lands after it still marks the chart saved. Records whether the
 * open map attached, for the canvas, and logs once with the cause when it did not.
 */
function attachLoadedBoundaries(
  loaded: LoadedGeography,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
  saved: SavedRefs,
): void {
  const before = latestState.current.history.present;
  dispatch({ type: 'boundariesAttached', loaded });
  const after = latestState.current.history.present;
  if (saved.project.current === before) saved.project.current = after;
  const inFlight = saved.writing.current;
  if (inFlight?.project === before) saved.writing.current = { ...inFlight, project: after };
  if (loaded.id === undefined || needsGeography(before) !== loaded.id) return;
  const attached = needsGeography(after) !== loaded.id;
  recordAttach(loaded.id, attached);
  if (!attached) logAttachFailure(after, loaded);
}

/**
 * Attaches a bundled set to the open chart when it loads, whether Try again, a press that needed
 * it or another chart loaded it, and answers the canvas's Try again: it loads the set the open map
 * waits for, or, when that set has loaded and would not attach, tries the attach again.
 */
function useBoundaryAttach(
  session: ChartSession | null,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
  saved: SavedRefs,
): void {
  useEffect(() => {
    if (!session) return;
    const attach = (loaded: LoadedGeography) =>
      attachLoadedBoundaries(loaded, latestState, dispatch, saved);
    const stopLoaded = onGeographyLoaded(attach);
    const stopRetry = onBoundaryRetry(() => {
      const id = needsGeography(latestState.current.history.present);
      if (!id) return;
      const loaded = loadedGeography(id);
      if (loaded) {
        attach(loaded);
        return;
      }
      ensureGeography(id).catch((error: unknown) => {
        if (error instanceof GeographyLoadError)
          console.warn(`Could not load the ${error.setName} boundaries again.`, error);
        else console.error(`Loading the ${id} boundaries again failed unexpectedly.`, error);
      });
    });
    return () => {
      stopLoaded();
      stopRetry();
    };
  }, [session, latestState, dispatch, saved]);
}

function useChartSave(
  session: ChartSession | null,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
) {
  const currentSession = useRef<ChartSession | null>(null);
  const savedProject = useRef<StudioProject | null>(null);
  const savedAssistant = useRef<AssistantRecord | null>(null);
  const writing = useRef<SaveAttempt | null>(null);
  const stoppedOverwrite = useRef(false);
  const pendingReload = useRef<OutsideReload | null>(null);
  const [reloadAttempt, setReloadAttempt] = useState<OutsideReload | null>(null);
  useLayoutEffect(() => {
    currentSession.current = session;
    savedProject.current = latestState.current.history.present;
    savedAssistant.current = latestState.current.assistant;
    writing.current = null;
    stoppedOverwrite.current = false;
    return () => {
      currentSession.current = null;
      pendingReload.current?.completion.resolve(false);
      pendingReload.current = null;
    };
  }, [session, latestState]);
  useLayoutEffect(() => {
    if (!reloadAttempt || pendingReload.current !== reloadAttempt) return;
    const applied =
      currentSession.current === reloadAttempt.session &&
      latestState.current.history.present === reloadAttempt.project;
    if (applied) {
      savedProject.current = reloadAttempt.project;
      if (reloadAttempt.change) {
        for (const listener of outsideReloadListeners)
          listener(reloadAttempt.session.id, reloadAttempt.change, reloadAttempt.project);
      }
    }
    pendingReload.current = null;
    reloadAttempt.completion.resolve(applied);
  }, [reloadAttempt, latestState]);

  const write = useCallback(
    async (overwrite = false) => {
      if (!session || latestState.current.access !== 'owner') return false;
      const replacesConflict = overwrite || stoppedOverwrite.current;
      const project = latestState.current.history.present;
      const assistant = latestState.current.assistant;
      const previous = writing.current;
      if (
        previous?.overwrite === replacesConflict &&
        previous?.session === session &&
        previous.project === project &&
        previous.assistant === assistant
      )
        return previous.completion;

      if (currentSession.current === session) dispatch({ type: 'saveScheduled' });
      const completion = (
        replacesConflict && latestState.current.conflictRevision !== null
          ? session.overwrite(project, undefined, latestState.current.conflictRevision)
          : session.save(project)
      ).then((saved) => {
        const latest = writing.current?.completion === completion;
        // An attach that landed during the write moved it onto the attached project, which
        // saves the same text: that is the project now saved.
        const written = (latest && writing.current?.project) || project;
        if (latest) {
          writing.current = null;
          stoppedOverwrite.current = saved.status === 'stopped' && replacesConflict;
        }
        if (currentSession.current === session) {
          if (saved.status !== 'stopped') dispatch({ type: 'storeResumed' });
          if (saved.status !== 'saved') reportSave(dispatch, saved, session);
          else if (latest) {
            savedProject.current = written;
            savedAssistant.current = assistant;
            if (
              latestState.current.history.present === written &&
              latestState.current.assistant === assistant
            )
              reportSave(dispatch, saved, session);
          }
        }
        return saved.status === 'saved';
      });
      writing.current = { session, project, assistant, completion, overwrite: replacesConflict };
      return completion;
    },
    [session, latestState, dispatch],
  );
  // Reads the session this render opened, not currentSession, which is already null when
  // the leave save asks during unmount.
  const hasUnsavedEdits = useCallback(
    () =>
      session !== null &&
      (writing.current !== null ||
        savedProject.current !== latestState.current.history.present ||
        savedAssistant.current !== latestState.current.assistant),
    [session, latestState],
  );
  useEffect(() => {
    if (!session) return;
    return session.followChanges({
      hasUnsavedEdits,
      async reload(outsideProject, change, editor) {
        // The file holds a bundled map without its boundaries; attach them before it replaces
        // the open project, so the outside change stays one undo step that draws.
        const project = await attachOpened(outsideProject);
        if (currentSession.current !== session) return false;
        const base = latestState.current.history.present;
        const attempt = { session, project, change, completion: Promise.withResolvers<boolean>() };
        pendingReload.current = attempt;
        // A local update guarantees a commit even when the reducer rejects the action unchanged.
        setReloadAttempt(attempt);
        dispatch({ type: 'outsideChartChanged', project, base, change, editor });
        return attempt.completion.promise;
      },
    });
  }, [session, hasUnsavedEdits, dispatch, latestState]);
  useEffect(
    () =>
      onStoreReconnect(() => {
        if (!latestState.current.storeStopped) return;
        if (hasUnsavedEdits()) void write(stoppedOverwrite.current);
        else {
          dispatch({ type: 'storeResumed' });
          dispatch({ type: 'saveSucceeded' });
        }
      }),
    [latestState, write, hasUnsavedEdits, dispatch],
  );
  const saved = useMemo<SavedRefs>(() => ({ project: savedProject, writing }), []);
  useBoundaryAttach(session, latestState, dispatch, saved);
  const pendingWrite = useCallback(() => writing.current?.completion ?? null, []);
  return { write, hasUnsavedEdits, pendingWrite };
}

/**
 * Warns before a reload loses the cell text kept in the editor's notice, for a viewer too, and
 * hands that text to the library when the editor closes. It doesn't depend on the session: the
 * text outlives a reload of the chart from the store, including one that fails.
 */
function useKeptCellText(latestState: RefObject<EditorState>): void {
  const { setDrafts } = useCellDrafts();
  useEffect(() => guardUnload(() => latestState.current.cellDraftNotice !== null), [latestState]);
  useEffect(
    () => () => {
      // The grid's layout cleanup has already handed unfinished text to the editor.
      const { cellDraftNotice, history } = latestState.current;
      if (!cellDraftNotice) return;
      const title = chartTitle(history.present.spec);
      const id = crypto.randomUUID();
      setDrafts((all) => [...all, { id, title, message: cellDraftNotice.message }]);
    },
    [latestState, setDrafts],
  );
}

/**
 * Writes any unsaved edit when the editor leaves the chart, even one whose
 * save already failed, and reports a failed final write on the library.
 * A reload asks first until that write settles.
 * Its cleanup runs before useChartLock's, so the lock waits for this write.
 */
function useLeaveSave(
  session: ChartSession | null,
  latestState: RefObject<EditorState>,
  write: () => Promise<boolean>,
  hasUnsavedEdits: () => boolean,
): void {
  // A reload can tear down the page before the pagehide write finishes. A passive effect, so on
  // unmount this guard lasts until the cleanup below starts guarding the final write.
  useEffect(() => {
    if (!session) return;
    return guardUnload(hasUnsavedEdits);
  }, [session, hasUnsavedEdits]);
  useEffect(() => {
    if (!session) return;
    return installLeaveGuard((proceed) => {
      if (latestState.current.access !== 'owner' || !hasUnsavedEdits()) {
        proceed();
        return;
      }
      // Agent open requests wait for pending edits. Ordinary navigation saves on unmount.
      void write().then(proceed);
    });
  }, [session, latestState, write, hasUnsavedEdits]);
  useEffect(() => {
    if (!session) return;
    return () => {
      const next = parseAppRoute(location.hash);
      if (next.name === 'chart' && next.id === session.id) return;
      if (!hasUnsavedEdits()) return;
      const project = latestState.current.history.present;
      const stopGuarding = guardUnload(() => true);
      // A failed write's notice guards its own file before this guard stops.
      void write()
        .then((saved) => {
          if (!saved) reportUnsavedLeave(project, session.id);
        })
        .finally(stopGuarding);
    };
  }, [session, latestState, write, hasUnsavedEdits]);
}

/** What {@link useAutosave} returns. */
export interface AutosaveHandle {
  /** Saves now, or with `overwrite` replaces another tab's newer version; resolves whether it saved. */
  save(overwrite?: boolean): Promise<boolean>;
  /** Saves any unsaved edit now; resolves true when nothing is left unsaved. */
  flush(): Promise<boolean>;
  /** Whether leaving or reloading would lose an edit. */
  needsRecovery(): boolean;
  /** Records a successful project download while locked out of saving. */
  downloaded(project: StudioProject): void;
  /** Stops autosave when the lock is lost and reports whether edits were left unsaved. */
  stop(): boolean;
  /** The save still being written, if any. */
  pendingWrite(): Promise<boolean> | null;
}

/** Saves edits after a short delay or immediately when the editor needs to flush. */
export function useAutosave(
  present: StudioProject,
  assistant: AssistantRecord | null,
  session: ChartSession | null,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
  access: ChartAccess,
): AutosaveHandle {
  const { write, hasUnsavedEdits, pendingWrite } = useChartSave(session, latestState, dispatch);
  useKeptCellText(latestState);
  // A download protects the viewer's copy without marking the store up to date.
  const copy = useRef<StudioProject | null>(null);
  const downloaded = useCallback(
    (project: StudioProject) => {
      if (latestState.current.access === 'viewer') copy.current = project;
    },
    [latestState],
  );
  const needsRecovery = useCallback(
    () =>
      hasUnsavedEdits() &&
      (latestState.current.access === 'owner' ||
        copy.current !== latestState.current.history.present),
    [hasUnsavedEdits, latestState],
  );
  useLeaveSave(session, latestState, write, needsRecovery);
  const waiting = useRef<ChartSession | null>(null);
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
    const pending = isPendingData(present);
    const firstImport = session && waiting.current === session && !pending;
    waiting.current = pending ? session : null;
    // A viewer schedules nothing; write() refuses too, for saves the flush paths start.
    if (!session || !latestState.current.autosaveArmed || access !== 'owner') return;
    dispatch({ type: 'saveScheduled' });
    const flush = () => {
      if (
        timer.current !== scheduled ||
        latestState.current.history.present !== present ||
        latestState.current.assistant !== assistant
      )
        return;
      if (hasUnsavedEdits()) void save();
      else dispatch({ type: 'saveSucceeded' });
    };
    const saveUnsaved = () => {
      if (hasUnsavedEdits()) void save();
    };
    const whenHidden = () => {
      if (document.visibilityState === 'hidden') saveUnsaved();
    };
    // Filling a waiting draft retires its private search. Start saving now, but
    // keep the leave listeners so they can retry a failed write.
    const scheduled = firstImport ? null : setTimeout(flush, AUTOSAVE_DELAY_MS);
    timer.current = scheduled;
    if (firstImport) flush();
    window.addEventListener('pagehide', saveUnsaved);
    document.addEventListener('visibilitychange', whenHidden);
    return () => {
      if (timer.current === scheduled) timer.current = null;
      if (scheduled !== null) clearTimeout(scheduled);
      window.removeEventListener('pagehide', saveUnsaved);
      document.removeEventListener('visibilitychange', whenHidden);
    };
  }, [present, assistant, session, latestState, dispatch, save, hasUnsavedEdits, access]);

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
  return { save, flush, stop, pendingWrite, needsRecovery, downloaded };
}
