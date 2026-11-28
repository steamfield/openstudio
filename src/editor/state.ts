import type {
  DesignDiagnostic,
  DesignQuestion,
  ReaderSelection,
  SpecPatch,
} from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import { type DocumentHistory, editDocument, redoDocument, undoDocument } from '../document';
import type { RecoveryDraft } from '../drafts';
import type { SupportedSpec } from '../Preview';
import { revenueSpec } from '../patterns';
import { newProject, type StudioProject, updateSpec } from '../project';
import type { EditorRoute, VisualizeTab } from './routes';

/**
 * The editor's state and the reducer that changes it. Pure: no storage, timers
 * or DOM. Side effects live in the commands and the provider.
 */

/** Where an import came from: a saved project, a new document, or new rows for this design. */
export type ImportKind = 'project' | 'new' | 'replace';

/** A file format the Publish step exports. */
export type ExportFormat = 'svg' | 'png' | 'csv';

/** Which rows the Data step shows: the source as imported, or the prepared rows the chart plots. */
export type DataView = 'source' | 'prepared';

/** Where the latest edit is on its way to the browser's draft slot. */
export type SaveStatus = 'idle' | 'pending' | 'saved' | 'failed';

/** The modal dialog that is open, if any. */
export type EditorDialog = 'import' | 'json' | 'fix';

/**
 * What raised a notice: opening the draft slot, a failed save, an export, or
 * any other command. The notice row offers "Download project" only for `save`.
 */
export type NoticeSource = 'draft' | 'save' | 'export' | 'command';

/** A message in the notice row under the top bar. */
export interface EditorNotice {
  /** `info` for progress and recoveries, `danger` for a failure that needs action. */
  tone: 'info' | 'danger';
  /** What happened, then what to do. */
  message: string;
  /** What raised it, which decides the actions the row offers. */
  source: NoticeSource;
}

/** No observation previewed or pinned. */
export const EMPTY_SELECTION: ReaderSelection = { preview: null, pinned: [], announcement: '' };

/** Everything the editor remembers between renders, grouped by the part of the screen that uses it. */
export interface EditorState {
  /** The document and its undo history. */
  history: DocumentHistory<StudioProject>;
  /** Set by an edit, so the next new present is saved; Workbench's `changed` ref. */
  autosaveArmed: boolean;
  /** The sample the document started from: 'line', '' after an import or restore, or a pattern id. */
  sample: string;

  /** The draft slot's state as the top bar shows it. */
  saveStatus: SaveStatus;
  /** True when saving could overwrite an original draft the browser could not preserve. */
  autosaveBlocked: boolean;
  /** Unreadable or replaced drafts kept in this browser, oldest first. */
  recoveries: RecoveryDraft[];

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

/** The editor before a draft is read: the revenue sample on Visualize, Refine, at 768px. */
export function initialEditorState(): EditorState {
  return {
    history: { past: [], present: newProject(revenueSpec), future: [] },
    autosaveArmed: false,
    sample: 'line',
    saveStatus: 'idle',
    autosaveBlocked: false,
    recoveries: [],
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
  | { type: 'draftOpened'; recoveries: RecoveryDraft[]; autosaveBlocked: boolean; message: string }
  | { type: 'draftRestored'; project: StudioProject }
  | { type: 'projectCommitted'; project: StudioProject }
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
  | { type: 'saveFailed'; message: string }
  | { type: 'routeChanged'; route: EditorRoute };

/** One reducer per action type, each given the action already narrowed to its type. */
type ActionReducers = {
  [Type in EditorAction['type']]: (
    state: EditorState,
    action: Extract<EditorAction, { type: Type }>,
  ) => EditorState;
};

/** Edits arm autosave so the provider saves the present they produce. */
const documentReducers = {
  draftOpened: (state, { recoveries, autosaveBlocked, message }) => ({
    ...state,
    recoveries,
    autosaveBlocked,
    notice: message ? { tone: 'info', message, source: 'draft' } : null,
  }),
  draftRestored: (state, { project }) => ({
    ...state,
    history: { past: [], present: project, future: [] },
    saveStatus: 'saved',
    sample: '',
  }),
  projectCommitted: (state, { project }) => ({
    ...state,
    history: editDocument(state.history, project),
    autosaveArmed: true,
    selection: EMPTY_SELECTION,
  }),
  specChanged: (state, { spec }) => ({
    ...state,
    history: editDocument(state.history, updateSpec(state.history.present, spec)),
    autosaveArmed: true,
  }),
  undone: (state) => ({ ...state, history: undoDocument(state.history), autosaveArmed: true }),
  redone: (state) => ({ ...state, history: redoDocument(state.history), autosaveArmed: true }),
  imported: (state, { kind }) => ({
    ...state,
    sample: '',
    roles: {},
    previewYear: null,
    selection: EMPTY_SELECTION,
    dialog: null,
    visualizeTab: kind === 'new' ? 'chart-type' : state.visualizeTab,
  }),
  sampleChosen: (state, { id }) => ({
    ...state,
    sample: id,
    roles: {},
    previewYear: null,
    selection: EMPTY_SELECTION,
  }),
} satisfies Partial<ActionReducers>;

/** Suggestions, the canvas, the data view and navigation memory. */
const canvasReducers = {
  questionChanged: (state, { question }) => ({ ...state, question }),
  rolesChanged: (state, { roles }) => ({ ...state, roles }),
  widthChanged: (state, { width }) => ({ ...state, width }),
  replayed: (state) => ({ ...state, replay: state.replay + 1 }),
  editingSet: (state, { editing }) => ({
    ...state,
    editing,
    previewYear: null,
    selection: EMPTY_SELECTION,
  }),
  previewYearChanged: (state, { year }) => ({ ...state, previewYear: year, editing: false }),
  selectionChanged: (state, { selection }) => ({ ...state, selection }),
  diagnosticsChanged: (state, { diagnostics }) => ({ ...state, diagnostics }),
  renderFailed: (state, { message }) => ({ ...state, renderError: message }),
  // The preview reports every successful draw, so an unchanged state keeps its identity.
  renderRecovered: (state) =>
    state.renderError === null ? state : { ...state, renderError: null },
  dataViewChanged: (state, { view }) => ({ ...state, dataView: view }),
  routeChanged: (state, { route }) =>
    route.name === 'visualize' ? { ...state, visualizeTab: route.tab } : state,
} satisfies Partial<ActionReducers>;

/** Export progress, dialogs, notices and the save status. */
const overlayReducers = {
  exportFormatChanged: (state, { format }) => ({ ...state, exportFormat: format }),
  exportStarted: (state) => ({ ...state, exporting: true }),
  exportEnded: (state, { message }) => ({
    ...state,
    exporting: false,
    notice: { tone: 'info', message, source: 'export' },
  }),
  dialogOpened: (state, { dialog }) => ({ ...state, dialog }),
  fixPreviewed: (state, { patch }) => ({ ...state, dialog: 'fix', patch }),
  dialogClosed: (state) => ({ ...state, dialog: null, patch: null }),
  noticeShown: (state, { message, tone = 'info' }) => ({
    ...state,
    notice: { tone, message, source: 'command' },
  }),
  noticeDismissed: (state) => ({ ...state, notice: null }),
  saveScheduled: (state) => ({ ...state, saveStatus: 'pending' }),
  saveSucceeded: (state) => ({ ...state, saveStatus: 'saved' }),
  saveFailed: (state, { message }) => ({
    ...state,
    saveStatus: 'failed',
    notice: { tone: 'danger', message, source: 'save' },
  }),
} satisfies Partial<ActionReducers>;

const reducers: ActionReducers = { ...documentReducers, ...canvasReducers, ...overlayReducers };

/** The next state after `action`. Never mutates `state`. */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const reduce = reducers[action.type] as (state: EditorState, action: EditorAction) => EditorState;
  return reduce(state, action);
}
