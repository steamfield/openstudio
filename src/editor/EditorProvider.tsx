import {
  createContext,
  type Dispatch,
  type JSX,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { AuthoringDrafts } from '../AuthoringDrafts';
import { useChartStore } from '../app/StoreProvider';
import { redoLabel as nextRedoLabel, undoLabel as nextUndoLabel } from '../core/history';
import type { PreviewHandle, SupportedSpec } from '../Preview';
import { createCommands, type EditorCommands } from './commands';
import { useAutosave, useChartRestore, useRouteMemory, useUndoKeys } from './effects';
import { chartHash, type EditorRoute } from './routes';
import {
  type PrimaryAction,
  type SaveBadge,
  selectExportFormat,
  selectFailedChecks,
  selectHasData,
  selectIsChart,
  selectIsTable,
  selectPreviewSpec,
  selectPrimaryAction,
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
 * The editor's provider: it holds the reducer and runs the effects: chart restore on mount, autosave, the undo keys and route
 * memory. Components read state, derived values and commands through
 * {@link useEditor}.
 */

/** Props for {@link EditorProvider}. */
export interface EditorProviderProps {
  /** The chart this editor works on. */
  chartId: string;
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
  /** The id of the open chart. */
  chartId: string;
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
  /** Whether the visualization is a chart, not a map or a table. */
  isChart: boolean;
  /** Whether the visualization is a table. */
  isTable: boolean;
  /** Whether the visualization has any rows to draw. */
  hasData: boolean;
  /** The years "Preview through year" offers. */
  years: string[];
  /** The year the preview runs through, if the chart has years. */
  selectedYear: string | undefined;
  /** How many checks failed. */
  failedChecks: number;
  /** The save badge. */
  saveBadge: SaveBadge;
  /** The screen's one primary button; each candidate is primary only when it is this one. */
  primaryAction: PrimaryAction;
  /** The format an export produces. */
  exportFormat: ExportFormat;
  /** Whether there is an edit to undo. */
  canUndo: boolean;
  /** Whether there is an edit to redo. */
  canRedo: boolean;
  /** The label of the change Undo reverts, such as "Set motion to off"; null when there is none. */
  undoLabel: string | null;
  /** The label of the change Redo applies again; null when there is none. */
  redoLabel: string | null;
  /** The canvas preview, for image exports and clearing a pinned observation. */
  previewRef: RefObject<PreviewHandle | null>;
}

const EditorContext = createContext<EditorApi | null>(null);

/** The values {@link useDerivedValues} computes from the state. */
type DerivedValues = Pick<
  EditorApi,
  | 'spec'
  | 'previewSpec'
  | 'years'
  | 'title'
  | 'isChart'
  | 'isTable'
  | 'hasData'
  | 'selectedYear'
  | 'failedChecks'
  | 'saveBadge'
  | 'primaryAction'
  | 'exportFormat'
  | 'canUndo'
  | 'canRedo'
  | 'undoLabel'
  | 'redoLabel'
>;

/**
 * The derived values in {@link EditorApi} on `route`, with `previewSpec === spec`
 * whenever nothing is filtered. The object keeps its identity while every value does.
 */
function useDerivedValues(state: EditorState, route: EditorRoute): DerivedValues {
  const spec = selectSpec(state);
  const { previewYear, diagnostics, history } = state;
  const years = useMemo(() => selectYears(spec), [spec]);
  const previewSpec = useMemo(() => selectPreviewSpec(spec, previewYear), [spec, previewYear]);
  const title = selectTitle(spec);
  const isChart = selectIsChart(spec);
  const isTable = selectIsTable(spec);
  const hasData = selectHasData(spec);
  const selectedYear = selectSelectedYear(years, previewYear);
  const failedChecks = selectFailedChecks(diagnostics);
  const saveBadge = selectSaveBadge(state);
  const primaryAction = selectPrimaryAction(state, route);
  const exportFormat = selectExportFormat(state);
  const undoLabel = nextUndoLabel(history);
  const redoLabel = nextRedoLabel(history);
  return useMemo(
    () => ({
      spec,
      previewSpec,
      years,
      title,
      isChart,
      isTable,
      hasData,
      selectedYear,
      failedChecks,
      saveBadge,
      primaryAction,
      exportFormat,
      canUndo: undoLabel !== null,
      canRedo: redoLabel !== null,
      undoLabel,
      redoLabel,
    }),
    [
      spec,
      previewSpec,
      years,
      title,
      isChart,
      isTable,
      hasData,
      selectedYear,
      failedChecks,
      saveBadge,
      primaryAction,
      exportFormat,
      undoLabel,
      redoLabel,
    ],
  );
}

/**
 * Owns the editor's state: the reducer, chart restore, autosave and the undo
 * keys, with the authoring drafts around its children.
 */
export function EditorProvider({
  chartId,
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
  const { store } = useChartStore();
  const navigate = useCallback(
    (next: EditorRoute) => {
      const hash = chartHash(chartId, next);
      if (location.hash !== hash) location.hash = hash;
    },
    [chartId],
  );
  const commands = useMemo(
    () =>
      createCommands({
        getState: () => latestState.current,
        dispatch,
        navigate,
        preview: previewRef,
      }),
    [navigate],
  );
  useRouteMemory(route, dispatch);
  const ready = useChartRestore(store, chartId, restoreDraft, dispatch);
  useAutosave(state.history.present, store, restoreDraft ? chartId : null, latestState, dispatch);
  useUndoKeys(latestState, dispatch);
  const derived = useDerivedValues(state, route);
  const api = useMemo<EditorApi>(
    () => ({ ...commands, ...derived, state, dispatch, chartId, route, navigate, previewRef }),
    [commands, derived, state, chartId, route, navigate],
  );
  if (!ready) return <p className="type-body">Opening your charts</p>;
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
