import {
  createContext,
  type Dispatch,
  type JSX,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { AuthoringDrafts } from '../AuthoringDrafts';
import { createDraftSession } from '../drafts';
import type { PreviewHandle, SupportedSpec } from '../Preview';
import type { StudioProject } from '../project';
import { createCommands, type EditorCommands } from './commands';
import { type EditorRoute, formatRoute } from './routes';
import {
  type SaveBadge,
  selectExportFormat,
  selectFailedChecks,
  selectIsTable,
  selectPreviewSpec,
  selectSaveBadge,
  selectSelectedYear,
  selectSpec,
  selectTitle,
  selectYears,
} from './selectors';
import {
  type EditorAction,
  type EditorState,
  type ExportFormat,
  editorReducer,
  initialEditorState,
} from './state';

/**
 * The editor's provider: it holds the reducer and runs the effects Workbench
 * ran, which are draft restore on mount, autosave, the undo keys and route
 * memory. Components read state, derived values and commands through
 * {@link useEditor}.
 */

/** Props for {@link EditorProvider}. */
export interface EditorProviderProps {
  /** False after RecoveryBoundary's restart, so the provider starts from the sample. */
  restoreDraft: boolean;
  /** The route the location hash names. */
  route: EditorRoute;
  /** The editor's frame. */
  children: ReactNode;
}

/** Everything a component in the editor reads and calls, from {@link useEditor}. */
export interface EditorApi extends EditorCommands {
  /** The reducer's state. */
  state: EditorState;
  /** Sends an action to the reducer. */
  dispatch: Dispatch<EditorAction>;
  /** The current route. */
  route: EditorRoute;
  /** Moves to `route`, pushing a history entry. */
  navigate(route: EditorRoute): void;
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** The spec the canvas shows; the same object as `spec` when nothing is filtered. */
  previewSpec: SupportedSpec;
  /** The visualization's title text. */
  title: string;
  /** Whether the visualization is a table. */
  isTable: boolean;
  /** The years "Preview through year" offers. */
  years: string[];
  /** The year the preview runs through, if the chart has years. */
  selectedYear: string | undefined;
  /** How many checks failed. */
  failedChecks: number;
  /** The save badge. */
  saveBadge: SaveBadge;
  /** The format an export produces. */
  exportFormat: ExportFormat;
  /** Whether there is an edit to undo. */
  canUndo: boolean;
  /** Whether there is an edit to redo. */
  canRedo: boolean;
  /** The canvas preview, for image exports and clearing a pinned observation. */
  previewRef: RefObject<PreviewHandle | null>;
}

type DraftSession = ReturnType<typeof createDraftSession>;

const AUTOSAVE_DELAY_MS = 350;
const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable=true]';

const EditorContext = createContext<EditorApi | null>(null);

/** Sets the location hash to `route`, which pushes a history entry, unless it already names it. */
function navigate(route: EditorRoute): void {
  const hash = formatRoute(route);
  if (window.location.hash !== hash) window.location.hash = hash;
}

/** Whether a key event came from a place where Cmd/Ctrl+Z edits text instead of the document. */
function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TEXT_ENTRY_SELECTOR) !== null;
}

/** Records each Visualize tab the route opens, so the step link can return to it. */
function useRouteMemory(route: EditorRoute, dispatch: Dispatch<EditorAction>): void {
  useEffect(() => dispatch({ type: 'routeChanged', route }), [route, dispatch]);
}

/** Opens the draft slot on mount and restores the draft it holds, unless `restoreDraft` is false. */
function useDraftRestore(
  drafts: DraftSession,
  restoreDraft: boolean,
  dispatch: Dispatch<EditorAction>,
): void {
  useEffect(() => {
    try {
      const { project, recoveries, autosaveBlocked, message } = drafts.open(restoreDraft);
      dispatch({ type: 'draftOpened', recoveries, autosaveBlocked, message });
      if (project) dispatch({ type: 'draftRestored', project });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      dispatch({ type: 'noticeShown', message });
    }
  }, [drafts, restoreDraft, dispatch]);
}

/**
 * Saves each new present once an edit has armed autosave: after a short delay,
 * or at once when the page is hidden or unloaded first.
 */
function useAutosave(
  present: StudioProject,
  drafts: DraftSession,
  latestState: RefObject<EditorState>,
  dispatch: Dispatch<EditorAction>,
): void {
  useEffect(() => {
    // Arming lives in the latest state, not in this effect's dependencies, so an
    // arm without a new present never saves.
    if (!latestState.current.autosaveArmed) return;
    dispatch({ type: 'saveScheduled' });
    const save = () => {
      try {
        drafts.save(present);
        dispatch({ type: 'saveSucceeded' });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        dispatch({ type: 'saveFailed', message });
      }
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    const timer = setTimeout(save, AUTOSAVE_DELAY_MS);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', saveWhenHidden);
    };
  }, [present, drafts, latestState, dispatch]);
}

/** Undoes on Cmd/Ctrl+Z and redoes with Shift, except while typing in a text field. */
function useUndoKeys(dispatch: Dispatch<EditorAction>): void {
  useEffect(() => {
    const undoOnShortcut = (event: KeyboardEvent) => {
      if (isTextEntry(event.target)) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      dispatch({ type: event.shiftKey ? 'redone' : 'undone' });
    };
    window.addEventListener('keydown', undoOnShortcut);
    return () => window.removeEventListener('keydown', undoOnShortcut);
  }, [dispatch]);
}

/** The derived values in {@link EditorApi}, with `previewSpec === spec` whenever nothing is filtered. */
function useDerivedValues(state: EditorState) {
  const spec = selectSpec(state);
  const { previewYear, diagnostics, history } = state;
  const years = useMemo(() => selectYears(spec), [spec]);
  const previewSpec = useMemo(() => selectPreviewSpec(spec, previewYear), [spec, previewYear]);
  return useMemo(
    () => ({
      spec,
      previewSpec,
      years,
      title: selectTitle(spec),
      isTable: selectIsTable(spec),
      selectedYear: selectSelectedYear(years, previewYear),
      failedChecks: selectFailedChecks(diagnostics),
      saveBadge: selectSaveBadge(state),
      exportFormat: selectExportFormat(state),
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
    }),
    [state, spec, previewSpec, years, previewYear, diagnostics, history],
  );
}

/**
 * Owns the editor's state: the reducer, draft restore, autosave and the undo
 * keys, with the authoring drafts around its children.
 */
export function EditorProvider({
  restoreDraft,
  route,
  children,
}: EditorProviderProps): JSX.Element {
  const [state, dispatch] = useReducer(editorReducer, undefined, initialEditorState);
  const latestState = useRef(state);
  // Layout effects run before every passive effect and event handler, so the
  // commands and autosave always read the committed state.
  useLayoutEffect(() => {
    latestState.current = state;
  }, [state]);
  const previewRef = useRef<PreviewHandle | null>(null);
  const [drafts] = useState(() => createDraftSession());
  const commands = useMemo(
    () =>
      createCommands({
        getState: () => latestState.current,
        dispatch,
        navigate,
        preview: previewRef,
        drafts,
      }),
    [drafts],
  );
  useRouteMemory(route, dispatch);
  useDraftRestore(drafts, restoreDraft, dispatch);
  useAutosave(state.history.present, drafts, latestState, dispatch);
  useUndoKeys(dispatch);
  const derived = useDerivedValues(state);
  const api = useMemo<EditorApi>(
    () => ({ ...commands, ...derived, state, dispatch, route, navigate, previewRef }),
    [commands, derived, state, route],
  );
  return (
    <EditorContext.Provider value={api}>
      <AuthoringDrafts source={state.history.present.source}>{children}</AuthoringDrafts>
    </EditorContext.Provider>
  );
}

/**
 * The editor's state, derived values and commands.
 * @throws Outside an {@link EditorProvider}.
 */
export function useEditor(): EditorApi {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error('The editor needs an EditorProvider.');
  return editor;
}
