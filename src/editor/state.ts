/** The editor state and its pure reducer. */

import type {
  DesignDiagnostic,
  DesignQuestion,
  ReaderSelection,
  SpecPatch,
} from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import { type NamedHistory, recordOperation, redoHistory, undoHistory } from '../core/history';
import { newProject, type StudioProject, updateSpec } from '../core/project';
import type { SupportedSpec } from '../Preview';
import { revenueSpec } from '../patterns';
import type { ChartMeta } from '../store/types';
import { canvasReducers } from './canvasReducers';
import { overlayReducers } from './overlayReducers';
import type { EditorRoute, VisualizeTab } from './routes';
import { EMPTY_SELECTION } from './selection';

/** Where an import came from: a saved project, a new document, or new rows for this design. */
export type ImportKind = 'project' | 'new' | 'replace';

/** A file format the Publish step exports. */
export type ExportFormat = 'svg' | 'png' | 'csv';

/** Which rows the Data step shows: the source as imported, or the prepared rows the chart plots. */
export type DataView = 'source' | 'prepared';

/** Where the latest edit is on its way to the chart store. */
export type SaveStatus = 'idle' | 'pending' | 'saved' | 'failed' | 'conflict';

/** The kind of failure reported by a chart write. */
export type SaveFailureKind = 'full' | 'failed';

/** The modal dialog that is open, if any. */
export type EditorDialog = 'import' | 'json' | 'fix';

/**
 * What raised a notice: opening the draft slot, a failed save, an export, or
 * any other command. The notice row offers "Download project" only for `save`.
 */
export type NoticeSource = 'draft' | 'save' | 'export' | 'command' | 'conflict';

/** A message in the notice row under the top bar. */
export interface EditorNotice {
  /** `info` for progress and recoveries, `danger` for a failure that needs action. */
  tone: 'info' | 'danger';
  /** What happened, then what to do. */
  message: string;
  /** What raised it, which decides the actions the row offers. */
  source: NoticeSource;
  /** The reason a write failed, when the source is save. */
  kind?: SaveFailureKind;
}

/** The canvas selection when nothing is previewed or pinned. */
export { EMPTY_SELECTION } from './selection';

/** Everything the editor remembers between renders, grouped by the part of the screen that uses it. */
export interface EditorState {
  /** The document and its undo history. */
  history: NamedHistory;
  /** Set by an edit, so the next new present is saved. */
  autosaveArmed: boolean;
  /** The chart's save state as the top bar shows it. */
  saveStatus: SaveStatus;
  /** The active save failure, retained while a retry is pending. */
  saveFailureKind: SaveFailureKind | null;
  /** Why this browser is keeping edits in memory only, when storage is unavailable. */
  unavailableReason: string | null;
  /** The Visualize tab the step link reopens. */
  visualizeTab: VisualizeTab;

  /** The question the chart type suggestions answer. */
  question: DesignQuestion;
  /** The fields chosen for the suggestions' roles. */
  roles: RecommendationRoles;

  /** The paper's maximum width in pixels. */
  width: number;
  /** Bumped to replay the chart's entrance. */
  replay: number;
  /** Whether direct chart editing is on. */
  editing: boolean;
  /** The last year the preview shows, or null for every year. */
  previewYear: string | null;
  /** The observation previewed or pinned on the chart. */
  selection: ReaderSelection;
  /** The checks the preview reports for the current chart. */
  diagnostics: DesignDiagnostic[];
  /** The chart engine's message when the preview could not draw the chart, else null. */
  renderError: string | null;

  /** The rows the Data step shows. */
  dataView: DataView;

  /** The format the Publish step exports, unless the document is a table. */
  exportFormat: ExportFormat;
  /** True while an export is being produced. */
  exporting: boolean;

  /** The open dialog, if any. */
  dialog: EditorDialog | null;
  /** The improvement the fix dialog previews, while it is open. */
  patch: SpecPatch | null;
  /** The notice row's message, if any. */
  notice: EditorNotice | null;
}

/** The editor before a chart is read: the revenue sample on Visualize, Refine, at 768px. */
export function initialEditorState(): EditorState {
  return {
    history: { past: [], present: newProject(revenueSpec), future: [] },
    autosaveArmed: false,
    saveStatus: 'idle',
    saveFailureKind: null,
    unavailableReason: null,
    visualizeTab: 'refine',
    question: 'comparison',
    roles: {},
    width: 768,
    replay: 0,
    editing: false,
    previewYear: null,
    selection: EMPTY_SELECTION,
    diagnostics: [],
    renderError: null,
    dataView: 'source',
    exportFormat: 'svg',
    exporting: false,
    dialog: null,
    patch: null,
    notice: null,
  };
}

/** Something that happened, which the reducer turns into the next state. */
export type EditorAction =
  | {
      type: 'chartOpened';
      project: StudioProject;
      revision: number;
      unavailableReason?: string | null;
    }
  | { type: 'projectCommitted'; project: StudioProject }
  | { type: 'operationApplied'; project: StudioProject; label: string }
  | { type: 'specChanged'; spec: SupportedSpec }
  | { type: 'undone' }
  | { type: 'redone' }
  | { type: 'imported'; kind: ImportKind }
  | { type: 'sampleChosen'; id: string }
  | { type: 'questionChanged'; question: DesignQuestion }
  | { type: 'rolesChanged'; roles: RecommendationRoles }
  | { type: 'widthChanged'; width: number }
  | { type: 'replayed' }
  | { type: 'editingSet'; editing: boolean }
  | { type: 'previewYearChanged'; year: string }
  | { type: 'selectionChanged'; selection: ReaderSelection }
  | { type: 'diagnosticsChanged'; diagnostics: DesignDiagnostic[] }
  | { type: 'renderFailed'; message: string }
  | { type: 'renderRecovered' }
  | { type: 'dataViewChanged'; view: DataView }
  | { type: 'exportFormatChanged'; format: ExportFormat }
  | { type: 'exportStarted' }
  | { type: 'exportEnded'; message: string }
  | { type: 'dialogOpened'; dialog: 'import' | 'json' }
  | { type: 'fixPreviewed'; patch: SpecPatch }
  | { type: 'dialogClosed' }
  | { type: 'noticeShown'; message: string; tone?: EditorNotice['tone'] }
  | { type: 'noticeDismissed' }
  | { type: 'saveScheduled' }
  | { type: 'saveSucceeded' }
  | { type: 'saveFailed'; kind: SaveFailureKind; message: string }
  | { type: 'saveConflicted'; current: ChartMeta }
  | { type: 'routeChanged'; route: EditorRoute };

/** One reducer per action type, each given the action already narrowed to its type. */
export type ActionReducers = {
  [Type in EditorAction['type']]: (
    state: EditorState,
    action: Extract<EditorAction, { type: Type }>,
  ) => EditorState;
};

const LEGACY_EDIT_LABEL = 'Edit the chart';

/** Edits arm autosave so the provider saves the present they produce. */
const documentReducers = {
  chartOpened: (state, { project, unavailableReason = null }) => ({
    ...state,
    history: { past: [], present: project, future: [] },
    autosaveArmed: false,
    saveStatus: 'saved',
    saveFailureKind: null,
    unavailableReason,
    roles: {},
    previewYear: null,
    selection: EMPTY_SELECTION,
    dialog: null,
    patch: null,
    notice: unavailableReason
      ? { tone: 'danger', message: unavailableReason, source: 'save', kind: 'failed' }
      : null,
  }),
  projectCommitted: (state, { project }) => ({
    ...state,
    history: recordOperation(state.history, project, LEGACY_EDIT_LABEL),
    autosaveArmed: true,
    selection: EMPTY_SELECTION,
  }),
  operationApplied: (state, { project, label }) => {
    const history = recordOperation(state.history, project, label);
    return history === state.history ? state : { ...state, history, autosaveArmed: true };
  },
  specChanged: (state, { spec }) => ({
    ...state,
    history: recordOperation(
      state.history,
      updateSpec(state.history.present, spec),
      LEGACY_EDIT_LABEL,
    ),
    autosaveArmed: true,
  }),
  undone: (state) => ({ ...state, history: undoHistory(state.history), autosaveArmed: true }),
  redone: (state) => ({ ...state, history: redoHistory(state.history), autosaveArmed: true }),
  imported: (state, { kind }) => ({
    ...state,
    roles: {},
    previewYear: null,
    selection: EMPTY_SELECTION,
    dialog: null,
    visualizeTab: kind === 'new' ? 'chart-type' : state.visualizeTab,
  }),
  sampleChosen: (state) => ({
    ...state,
    roles: {},
    previewYear: null,
    selection: EMPTY_SELECTION,
  }),
} satisfies Partial<ActionReducers>;

const reducers: ActionReducers = { ...documentReducers, ...canvasReducers, ...overlayReducers };

/** The next state after `action`. Never mutates `state`. */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const reduce = reducers[action.type] as (state: EditorState, action: EditorAction) => EditorState;
  return reduce(state, action);
}
