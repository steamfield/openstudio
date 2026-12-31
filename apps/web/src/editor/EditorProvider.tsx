/** Provides the open chart, editor state and commands to the editor frame. */

import {
  attachedGeographyOf,
  type MapDataReading,
  mapDataOf,
} from '@openstudio/core/geography/map-data';
import { redoLabel as nextRedoLabel, undoLabel as nextUndoLabel } from '@openstudio/core/history';
import { preparationProblem } from '@openstudio/core/preparation';
import { chartOf, mapOf } from '@openstudio/core/spec-kind';
import { starterTitleWarning } from '@openstudio/core/starter-title';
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
  useRef,
  useState,
} from 'react';
import { useOpeningStep } from '../app/Opening';
import { chartHash, type EditorRoute } from '../app/routes';
import { useChartStore, useThemeStore } from '../app/StoreProvider';
import { startingChartWidth } from '../store/folder-settings';
import type { ThemeAssets } from '../themes/theme-library';
import { AuthoringDrafts } from './AuthoringDrafts';
import { useAutosave } from './autosave';
import type { PreviewHandle, SupportedSpec } from './canvas/Preview';
import { type CommandDeps, createCommands, type EditorCommands } from './commands/commands';
import { type PendingOffer, useFindDataRequest } from './find-data-request';
import { useFirstSuggestion } from './first-suggestion';
import { openLibrary, useOpenChart } from './open-chart';
import { SocialLossDialog } from './SocialLossDialog';
import { useUndoKeys } from './shortcuts';
import {
  type PrimaryAction,
  type SaveBadge,
  selectFailedChecks,
  selectHasData,
  selectImageSource,
  selectIsChart,
  selectIsTable,
  selectPreviewSpec,
  selectPrimaryAction,
  selectSaveBadge,
  selectSelectedYear,
  selectSpec,
  selectTitle,
  selectYears,
} from './state/selectors';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from './state/state';
import { useChartLock } from './useChartLock';
import { type Publishing, usePublishing } from './usePublishing';
import { useRouteMemory } from './useRouteMemory';
import { useThemeFonts } from './useThemeFonts';

/** Props for {@link EditorProvider}. */
export interface EditorProviderProps {
  /** The chart this editor works on. */
  chartId: string;
  /** The route the location hash names. */
  route: EditorRoute;
  /** The editor's frame. */
  children: ReactNode;
}

/** Everything a component in the editor reads and calls, from {@link useEditor}. */
export interface EditorApi extends EditorCommands {
  /** The private data search offered on reopening an unfinished draft. */
  pendingSearch: PendingOffer;
  /** The reducer's state. */
  state: EditorState;
  /** First families that are not bundled and themeAssets cannot resolve; feeds Publish’s fallback notice. */
  missingFontFamilies: string[];
  themeFonts: ThemeAssets | null;
  /** Sends an action to the reducer. */
  dispatch: Dispatch<EditorAction>;
  /** Initial filing from the same read as the chart body. */
  initialProjectId?: string;
  /** The id of the open chart. */
  chartId: string;
  /** The current route. */
  route: EditorRoute;
  /** Moves to `route`, pushing a history entry. */
  /** Goes to `route`; `replace` swaps the current history entry instead of adding one. */
  navigate(route: EditorRoute, options?: { replace?: boolean }): void;
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** The spec the canvas shows; the same object as `spec` when nothing is filtered. */
  previewSpec: SupportedSpec;
  /** The filtered rows with only the authored chrome, shared by measurement and social previews. */
  imageSource: SupportedSpec;
  /** The visualization's title text. */
  title: string;
  /** Whether the visualization is a chart, not a map or a table. */
  isChart: boolean;
  /** Whether the visualization is a table. */
  isTable: boolean;
  /** Whether the visualization has any rows to draw. */
  hasData: boolean;
  /**
   * Why a pending import or a broken recipe blocks reader output. Undefined for current rows.
   */
  stalePreparation: string | undefined;
  /** Why the current chart cannot go to readers, independent of image format. */
  outputProblem: string | undefined;
  /** The years "Preview through year" offers. */
  years: string[];
  /** The year the preview runs through, if the chart has years. */
  selectedYear: string | undefined;
  /** The prepared map's checks, shared by the Publish badge and the checks themselves. */
  mapChecks: MapDataReading | 'pending' | undefined;
  /** How many checks failed. */
  failedChecks: number;
  /** The save badge. */
  saveBadge: SaveBadge;
  /** The screen's one primary button; each candidate is primary only when it is this one. */
  primaryAction: PrimaryAction;
  /** Whether there is an edit to undo. */
  canUndo: boolean;
  /** Whether there is an edit to redo. */
  canRedo: boolean;
  /** The label of the change Undo reverts, such as "Set motion to off"; null when there is none. */
  undoLabel: string | null;
  /** The label of the change Redo applies again; null when there is none. */
  redoLabel: string | null;
  /** The first broken step on Data, focused only after a request to review the recipe. */
  brokenStepRef: RefObject<HTMLSpanElement | null>;
  /** Request focus once the recipe disclosure is open. */
  reviewRecipeRef: RefObject<(() => void) | null>;
  /** The canvas preview, for selection and clearing a pinned observation. */
  previewRef: RefObject<PreviewHandle | null>;
  /** The editor's command dependencies for surfaces that run operations directly. */
  commandDeps: CommandDeps;
  /** Whether reloading would lose the only copy of an edit. */
  needsRecovery(): boolean;
  /** Flushes the owning tab if possible, steals the edit lock and reloads the chart. */
  takeOver(): Promise<void>;
  /** The chart's publication on an accounts server, with Publish and Unpublish. */
  publishing: Publishing;
}

const EditorContext = createContext<EditorApi | null>(null);

/** The values {@link useDerivedValues} computes from the state. */
type DerivedValues = Pick<
  EditorApi,
  | 'spec'
  | 'previewSpec'
  | 'imageSource'
  | 'years'
  | 'title'
  | 'isChart'
  | 'isTable'
  | 'hasData'
  | 'stalePreparation'
  | 'outputProblem'
  | 'selectedYear'
  | 'mapChecks'
  | 'failedChecks'
  | 'saveBadge'
  | 'primaryAction'
  | 'canUndo'
  | 'canRedo'
  | 'undoLabel'
  | 'redoLabel'
>;

/**
 * The derived values in {@link EditorApi} on `route`, with `previewSpec === spec`
 * whenever nothing is filtered.
 */
function useDerivedValues(state: EditorState, route: EditorRoute): DerivedValues {
  const spec = selectSpec(state);
  const { previewYear, diagnostics, history } = state;
  const years = useMemo(() => selectYears(spec), [spec]);
  const previewSpec = useMemo(() => selectPreviewSpec(spec, previewYear), [spec, previewYear]);
  const imageSource = useMemo(
    () => selectImageSource({ history, previewYear }, previewSpec),
    [history, previewYear, previewSpec],
  );
  const title = selectTitle(spec);
  const isChart = selectIsChart(spec);
  const isTable = selectIsTable(spec);
  const hasData = selectHasData(history.present);
  const stalePreparation = useMemo(() => preparationProblem(history.present), [history.present]);
  const selectedYear = selectSelectedYear(years, previewYear);
  const project = history.present;
  const mapChecks = useMemo(() => {
    if (stalePreparation || !project.geography || !mapOf(project.spec)) return;
    const geography = attachedGeographyOf(project);
    return geography ? mapDataOf(project, geography) : 'pending';
  }, [project, stalePreparation]);
  // Data holds the canvas at its last drawing. Count the same missing fields as
  // OpenChart's data.missing check without compiling a hidden chart on each edit, in place of
  // whatever that drawing found missing.
  const missingFields = useMemo(() => {
    const chart = chartOf(spec);
    if (route.name !== 'data' || !chart || stalePreparation) return 0;
    return [chart.encoding.x, chart.encoding.y].filter(
      (channel) =>
        channel &&
        chart.data.some((row) => row[channel.field] == null || row[channel.field] === ''),
    ).length;
  }, [spec, route.name, stalePreparation]);
  const failedChecks =
    missingFields +
    selectFailedChecks(
      route.name === 'data'
        ? diagnostics.filter(({ code }) => code !== 'data.missing')
        : diagnostics,
    ) +
    (!stalePreparation && starterTitleWarning(spec) ? 1 : 0) +
    (mapChecks && mapChecks !== 'pending' ? mapChecks.issues.length : 0);
  const saveBadge = selectSaveBadge(state);
  const primaryAction = selectPrimaryAction(state, route);
  const undoLabel = nextUndoLabel(history);
  const redoLabel = nextRedoLabel(history);
  return {
    spec,
    previewSpec,
    imageSource,
    years,
    title,
    isChart,
    isTable,
    hasData,
    stalePreparation,
    outputProblem: !hasData
      ? 'Add data before publishing.'
      : (stalePreparation ??
        (state.renderError !== null ? 'Fix the chart in Visualize before publishing.' : undefined)),
    selectedYear,
    mapChecks,
    failedChecks,
    saveBadge,
    primaryAction,
    undoLabel,
    redoLabel,
    canUndo: undoLabel !== null,
    canRedo: redoLabel !== null,
  };
}

/**
 * On an accounts server that allows publishing, Publish takes the primary from the image
 * download, so the Publish step still has one primary button.
 */
function publishingIsPrimary(primary: PrimaryAction, publishing: Publishing): PrimaryAction {
  const { state } = publishing;
  return primary === 'export' && state.status === 'ready' && state.publication.enabled
    ? 'publish'
    : primary;
}

function editorStateForRoute(): EditorState {
  const initial = initialEditorState(startingChartWidth());
  return history.state?.visualizeTab === 'chart-type'
    ? { ...initial, visualizeTab: 'chart-type' }
    : initial;
}

/**
 * Owns the editor's state: the reducer, chart restore, autosave and the undo
 * keys, with the authoring drafts around its children.
 */
export function EditorProvider({
  chartId,
  route,
  children,
}: EditorProviderProps): JSX.Element | null {
  const [state, setState] = useState(editorStateForRoute);
  // The reducer runs here rather than in React so latestState always holds the dispatched
  // state: commands can run several operations before React renders, and leave-save reads
  // the final record after the assistant disposes.
  const latestState = useRef(state);
  const dispatch = useCallback<Dispatch<EditorAction>>((action) => {
    const next = editorReducer(latestState.current, action);
    latestState.current = next;
    setState(next);
  }, []);
  const reviewRecipeRef = useRef<(() => void) | null>(null);
  const brokenStepRef = useRef<HTMLSpanElement | null>(null);
  const previewRef = useRef<PreviewHandle | null>(null);
  const { store, unavailableReason, location: storeLocation } = useChartStore();
  const { themes } = useThemeStore();
  const themeFonts = useThemeFonts(themes, state.history.present);
  const navigate = useCallback(
    (next: EditorRoute, { replace = false }: { replace?: boolean } = {}) => {
      const hash = chartHash(chartId, next);
      if (location.hash === hash) return;
      if (replace) location.replace(hash);
      else location.hash = hash;
    },
    [chartId],
  );
  useRouteMemory(route, dispatch);
  const { session, reload, initialProjectId } = useOpenChart(
    store,
    chartId,
    unavailableReason,
    dispatch,
    storeLocation,
    latestState,
  );
  const { save, flush, stop, pendingWrite, needsRecovery, downloaded } = useAutosave(
    state.history.present,
    state.assistant,
    session,
    latestState,
    dispatch,
    state.access,
  );
  const { takeOver } = useChartLock(chartId, dispatch, {
    flush,
    reload,
    stopAutosave: stop,
    needsRecovery,
    pendingWrite,
  });
  useUndoKeys(latestState, dispatch);
  const publishing = usePublishing({
    chartId,
    session,
    location: storeLocation,
    project: state.history.present,
    access: state.access,
    latestState,
    dispatch,
    flush,
  });
  const exportController = useRef<AbortController | null>(null);
  const chartExports = useMemo(
    () => ({
      urls: new Set<string>(),
      get signal() {
        if (!exportController.current) throw new Error('The chart export session is not mounted.');
        return exportController.current.signal;
      },
    }),
    [],
  );
  useLayoutEffect(() => {
    const controller = new AbortController();
    exportController.current = controller;
    return () => {
      controller.abort();
      for (const url of chartExports.urls) URL.revokeObjectURL(url);
      chartExports.urls.clear();
    };
  }, [chartExports]);
  const commandDeps = useMemo<CommandDeps>(
    () => ({
      getState: () => latestState.current,
      dispatch,
      navigate,
      chartExports,
      chart: {
        store,
        themes,
        location: storeLocation,
        id: chartId,
        route,
        isOpen: session !== null,
        currentHash: () => location.hash,
        openHash(hash, { showChartType, firstSuggestion }) {
          location.hash = hash;
          if (showChartType || firstSuggestion)
            history.replaceState(
              {
                ...history.state,
                ...(showChartType && { visualizeTab: 'chart-type' }),
                ...(firstSuggestion && { firstSuggestion: true }),
              },
              '',
            );
        },
        downloaded,
        openLibrary,
        reload,
        save,
        flush,
      },
    }),
    [
      navigate,
      store,
      themes,
      storeLocation,
      chartId,
      route,
      session,
      reload,
      save,
      flush,
      chartExports,
      downloaded,
      dispatch,
    ],
  );
  const commands = useMemo(() => createCommands(commandDeps), [commandDeps]);
  useFirstSuggestion(session, commands, state.history.present.spec);
  const pendingSearch = useFindDataRequest(session, dispatch, chartId, state);
  const derived = useDerivedValues(state, route);
  const api: EditorApi = {
    ...commands,
    ...derived,
    primaryAction: publishingIsPrimary(derived.primaryAction, publishing),
    pendingSearch,
    state,
    dispatch,
    chartId,
    initialProjectId,
    missingFontFamilies: themeFonts?.missingFamilies ?? [],
    themeFonts,
    route,
    navigate,
    previewRef,
    brokenStepRef,
    reviewRecipeRef,
    commandDeps,
    takeOver,
    needsRecovery,
    publishing,
  };
  useOpeningStep(!session);
  if (!session) return null;
  return (
    <EditorContext.Provider value={api}>
      <AuthoringDrafts source={state.history.present.source}>{children}</AuthoringDrafts>
      <SocialLossDialog />
    </EditorContext.Provider>
  );
}

/**
 * The editor's state, derived values and commands.
 * @throws {Error} Outside an {@link EditorProvider}.
 */
export function useEditor(): EditorApi {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error('The editor needs an EditorProvider.');
  return editor;
}
