import type {
  DesignDiagnostic,
  DesignQuestion,
  ReaderSelection,
  SpecPatch,
} from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import type { DocumentHistory } from '../document';
import type { RecoveryDraft } from '../drafts';
import type { SupportedSpec } from '../Preview';
import type { StudioProject } from '../project';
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

/** A message in the notice row under the top bar. */
export interface EditorNotice {
  /** `info` for progress and recoveries, `danger` for a failure that needs action. */
  tone: 'info' | 'danger';
  /** What happened, then what to do. */
  message: string;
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
  throw new Error('not implemented');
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

/** The next state after `action`. Never mutates `state`. */
export function editorReducer(_state: EditorState, _action: EditorAction): EditorState {
  throw new Error('not implemented');
}
