/** The editor state and its pure reducer. */

import type {
  AnnotationPlacementTool,
  DesignDiagnostic,
  DesignQuestion,
  SpecPatch,
} from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import { addDivider, settleTranscript } from '@openstudio/core/assistant/transcript';
import type { DrawnTicks } from '@openstudio/core/axis-ticks';
import type { ChartRef } from '@openstudio/core/chart-ref';
import { deriveChartType } from '@openstudio/core/chart-type';
import type { RepeatedObservationsError } from '@openstudio/core/composition';
import { DEFAULT_IMAGE_OPTIONS, type ImageOptions } from '@openstudio/core/export-options';
import { attachHistory } from '@openstudio/core/geography/attach';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import {
  closeGroup,
  type NamedHistory,
  recordOperation,
  redoHistory,
  reopenGroup,
  undoHistory,
} from '@openstudio/core/history';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { RepeatRetry } from '@openstudio/core/operations/repeat-fixes';
import type { OperationName } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { DEFAULT_CHART_WIDTH } from '@openstudio/core/render-report/sizes';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartColumns } from '@openstudio/core/shipped-data';
import type { SocialLayout } from '@openstudio/core/social-layout';
import { tableOf } from '@openstudio/core/spec-kind';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import type { ChartPerson } from '@openstudio/library/chart-person';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta } from '@openstudio/library/types';
import type { EditorRoute, VisualizeTab } from '../../app/routes';
import type { AgentChange } from '../../charts/library-events';
import { outsideEditLabel } from '../../charts/store-words';
import type { FindDataRequest } from '../../opendata/request';
import { optionalChartRef } from '../../shared/optional-chart-ref';
import { canvasReducers } from './canvasReducers';
import { importDivider } from './import-divider';
import { overlayReducers } from './overlayReducers';
import { perChartReset } from './per-chart';
import { markAfterEdit, type SelectedMark } from './selected-mark';
import { partAfterHistory, partReducers, targetAfterEdit } from './selection';
import { changeSocial, initialSocial, reconcileSocial, type SocialSelection } from './social';
import { hasSourceColumns } from './source-data';
import { selectionAfterHistory } from './table-column-selection';

/** An assistant change the inspector reveals on its own, on the Visualize tab that holds it. */
export interface ChangeReveal {
  operation: OperationName;
  key: string;
  tab: VisualizeTab;
  /** The formatted `ChartRef` the change targeted, if any. */
  ref?: string;
}

/** Which rows the Data step shows: the source as imported, or the prepared rows the chart plots. */
export type DataView = 'source' | 'prepared';

/** Where the latest edit is on its way to the chart store. */
export type SaveStatus = 'idle' | 'pending' | 'saved' | 'failed' | 'conflict';

/** The kind of failure reported by a chart write. */
export type SaveFailureKind = 'full' | 'failed' | 'retryable';

/** Whether this tab owns the chart's edit lock or views it read-only. */
export type ChartAccess = 'owner' | 'viewer';

/** The modal dialog that is open, if any. */
export type EditorDialog = 'import' | 'json' | 'fix';

/**
 * Edit notices follow history. The notice row offers "Download project" only for `save`.
 */
export type NoticeSource = 'draft' | 'save' | 'edit' | 'export' | 'command' | 'conflict';

/** `info` for progress and recoveries, `warning` for a refusal the author can fix, `danger` for a failure. */
export type EditorNoticeTone = 'info' | 'warning' | 'danger';

/** A recovery the notice row offers as a button. */
export type EditorNoticeAction = 'downloadProject' | 'openJson' | 'goToData' | 'undo';

/** A message in the notice row under the top bar. */
export interface EditorNotice {
  /** How the row shows it: its title color, icon and live-region role. */
  tone: EditorNoticeTone;
  /** What happened: the row's title. */
  message: string;
  /** What to do next, under the title. */
  body?: string;
  /** Further validation messages, behind Details. */
  details?: readonly string[];
  /** Set on a refused operation, the kind of notice a later good edit may clear. */
  refusal?: true | { column: string };
  /** Recoveries offered as buttons, in order. */
  actions?: readonly EditorNoticeAction[];
  /** What raised it, which decides the actions the row offers. */
  source: NoticeSource;
  /** The reason a write failed, when the source is save. */
  kind?: SaveFailureKind;
  /** The repeated categories and refused change offered for recovery. */
  repeats?: { error: RepeatedObservationsError; retry?: RepeatRetry };
  /** A shared-chart change refused because it would drop saved size adjustments. */
  socialLoss?: SocialLossChange;
}

/**
 * A shared-chart change that would drop saved size adjustments: the calls of the change, exactly
 * what they would lose, and the project they were checked on, so the author can confirm the change
 * only while that project is still current. `acknowledgedNotice` is the change's warning the
 * author already saw with the losses.
 */
export interface SocialLossChange {
  calls: readonly TypedOperationCall[];
  acknowledgedNotice?: string;
  losses: readonly SocialLayout[];
  project: StudioProject;
}

/** A source cell the Data grid should bring into view and focus: the row's identity value and the column. */
export interface RevealedCell {
  row: string;
  column: string;
}

/**
 * The table column whose settings are open. `index` is its position in `columns`; `field` guards
 * it, because two columns may show the same field and only the index tells them apart.
 */
export interface TableColumnSelection {
  field: string;
  index: number;
}

/** Session-only canvas scale; Fit follows the available desk width. */
export type CanvasZoom = { fit: true } | { fit: false; level: number };

/** Everything the editor remembers between renders, grouped by the part of the screen that uses it. */
export interface EditorState {
  /** The document and its undo history. */
  history: NamedHistory;
  /** The chart's rows permission and assistant transcript, saved beside the project body. */
  assistant: AssistantRecord | null;
  /** Whether a saved conversation exists that couldn't be read when the chart opened. */
  assistantUnreadable: boolean;
  /** One opening public-data request, consumed by the lazily mounted assistant. */
  findDataRequest: FindDataRequest | null;
  /** A contextual request for the composer; each press gets a fresh key. Never saved. */
  assistantRequest: { reviewSizes?: boolean; text: string; checks: string[]; key: string } | null;
  /** Set by an edit, so the next new present is saved. */
  autosaveArmed: boolean;
  /** The chart's save state as the top bar shows it. */
  saveStatus: SaveStatus;
  /** The revision shown for a whole-chart overwrite, even while another notice is visible. */
  conflictRevision: number | null;
  /** Whether the served store has stopped accepting requests. */
  storeStopped: boolean;
  /** Whether the stopped save needs a new accounts session. */
  signedOut: boolean;
  /** The active save failure, retained while a retry is pending. */
  saveFailureKind: SaveFailureKind | null;
  /** The time of the first edit not yet saved, or null when everything is saved. */
  unsavedSince: number | null;
  /** Whether this tab owns the chart's edit lock or views it read-only. */
  access: ChartAccess;
  /** Why this browser is keeping edits in memory only, when storage is unavailable. */
  unavailableReason: string | null;
  /** The Visualize tab the step link reopens. */
  visualizeTab: VisualizeTab;
  /** The step the last `routeChanged` named. */
  routeStep: EditorRoute['name'] | null;

  /** The question the chart type suggestions answer. */
  question: DesignQuestion | null;
  /** The fields chosen for the suggestions' roles. */
  roles: RecommendationRoles;

  /** The paper's maximum width in pixels. */
  width: number;
  /** Kept while this editor is mounted, never serialized with a project. */
  zoom: CanvasZoom;
  /** Bumped to replay the chart's entrance. */
  replay: number;
  /** The last year the preview shows, or null for every year. */
  previewYear: string | null;
  /**
   * Counts the changes that clear the canvas's reader selection: opening a chart or an import.
   * The selection itself lives in the canvas, so a hover re-renders
   * only the canvas, not every reader of the editor state.
   */
  selectionResets: number;
  /** The checks the preview reports for the current chart. */
  diagnostics: DesignDiagnostic[];
  /** The table column whose settings Refine shows, or null for none. */
  tableColumn: TableColumnSelection | null;
  /** The chart part selected on the canvas, or null. */
  selectedPart: ChartRef | null;
  /** Last explicit choice for the draft. Keep a missing ref so Send can explain it. */
  requestTarget: ChartRef | { kind: 'missing'; ref: ChartRef } | null;
  /**
   * The bar or column clicked inside the selected series, by category. Transient: never saved,
   * cleared by any other selection, and kept through an edit only while it names one mark.
   */
  selectedMark: SelectedMark | null;
  /** Unsubmitted notes by category field, category and measure, for this chart only. */
  markDrafts: ReadonlyMap<string, string>;
  /** Whether the visible assistant setup owns the primary action. */
  assistantSetupVisible: boolean;
  /** The assistant change whose inspector section is revealed; each press has a fresh key. */
  markedChange: {
    operation: OperationName;
    key: string;
    replyId: string;
    changeIndex: number;
    ref?: string;
  } | null;
  /**
   * The assistant change the visible inspector is showing on its own, without a click: its
   * section opens, scrolls into view and flashes once, and nothing stays marked. Each change has a
   * fresh key. Cleared once the flash has played, on a canvas or column selection, and when the
   * route leaves its Visualize tab, so returning never replays it.
   */
  changeReveal: ChangeReveal | null;
  /** An explicit request to focus an inspector input, consumed after its section opens. Never saved. */
  focusRequest: { key: string; field: string } | null;
  /** Stable ids of notes the canonical layout could not place. */
  unplaced: string[];
  /** Numeric ticks drawn in the canonical layout. */
  drawnTicks: DrawnTicks;
  /** The note tool armed on the canvas, or null. */
  placementTool: AnnotationPlacementTool | null;
  /** The chart engine's message when the preview could not draw the chart, else null. */
  renderError: string | null;

  /** The rows the Data step shows. */
  dataView: DataView;
  /** The cell the Data grid pages to and focuses next, until the grid reports it handled. */
  revealedCell: RevealedCell | null;

  /** Image settings for this editor session, never saved with the project. */
  imageOptions: ImageOptions;
  social: SocialSelection;
  /** Rounded DOM measurement of the paper, kept for Publish's Chart size and table default. */
  previewWidth: number;
  /** True while an export is being produced. */
  exporting: boolean;

  /** The open dialog, if any. */
  dialog: EditorDialog | null;
  /** Text the import dialog starts with, such as a paste on the Data step, or null for none. */
  importDraft: string | null;
  /** The improvement the fix dialog previews, while it is open. */
  patch: SpecPatch | null;
  /** The notice row's message, if any. */
  notice: EditorNotice | null;
  /** Uncommitted cell text remains available beside save failures until the author dismisses it. */
  cellDraftNotice: { message: string; body: string } | null;
}

/** The narrowest and widest preview width, in pixels, that the canvas toolbar accepts. */
export const PREVIEW_WIDTH_RANGE = { min: 280, max: 2400 } as const;

/** The editor before a chart is read: the revenue sample on Visualize, Refine, at `width` pixels. */
export function initialEditorState(width: number = DEFAULT_CHART_WIDTH): EditorState {
  return {
    history: { past: [], present: newProject(revenueSpec), future: [] },
    assistant: null,
    assistantUnreadable: false,
    findDataRequest: null,
    assistantRequest: null,
    autosaveArmed: false,
    saveStatus: 'idle',
    conflictRevision: null,
    storeStopped: false,
    signedOut: false,
    saveFailureKind: null,
    unsavedSince: null,
    access: 'owner',
    unavailableReason: null,
    visualizeTab: 'refine',
    routeStep: null,
    question: null,
    roles: {},
    width,
    zoom: { fit: true },
    replay: 0,
    previewYear: null,
    selectionResets: 0,
    diagnostics: [],
    tableColumn: null,
    selectedPart: null,
    requestTarget: null,
    selectedMark: null,
    markDrafts: new Map(),
    assistantSetupVisible: false,
    markedChange: null,
    changeReveal: null,
    focusRequest: null,
    unplaced: [],
    drawnTicks: {},
    placementTool: null,
    renderError: null,
    dataView: 'source',
    revealedCell: null,
    social: initialSocial(),
    imageOptions: structuredClone(DEFAULT_IMAGE_OPTIONS),
    previewWidth: width,
    exporting: false,
    dialog: null,
    importDraft: null,
    patch: null,
    notice: null,
    cellDraftNotice: null,
  };
}

/** Something that happened, which the reducer turns into the next state. */
export type EditorAction =
  | { type: 'socialChanged'; change: Partial<SocialSelection> }
  | {
      type: 'chartOpened';
      project: StudioProject;
      revision: number;
      unavailableReason?: string | null;
      assistant?: AssistantRecord | null;
      assistantUnreadable?: boolean;
    }
  | {
      type: 'outsideChartChanged';
      project: StudioProject;
      base: StudioProject;
      change?: AgentChange;
      editor?: ChartPerson;
    }
  | { type: 'boundariesAttached'; loaded: LoadedGeography }
  | { type: 'assistantRecordChanged'; record: AssistantRecord }
  | { type: 'findDataRequested'; request: FindDataRequest }
  | { type: 'findDataCleared' }
  | { type: 'assistantRequested'; reviewSizes?: boolean; text: string; checks: string[] }
  | {
      type: 'operationApplied';
      project: StudioProject;
      label: string;
      group?: string;
      notice?: string;
    }
  | { type: 'editGroupClosed'; group?: string }
  | { type: 'editGroupReopened'; group: string }
  | { type: 'undone' }
  | { type: 'redone' }
  | { type: 'imported' }
  | { type: 'proposalAccepted' }
  | { type: 'assistantSetupVisibilityChanged'; visible: boolean }
  | { type: 'changeRevealed'; reveal: ChangeReveal }
  | { type: 'changeRevealEnded'; key: string }
  | {
      type: 'changeMarked';
      change: {
        operation: OperationName;
        key: string;
        replyId: string;
        changeIndex: number;
        ref?: string;
      } | null;
    }
  | { type: 'partSelected'; part: ChartRef; field?: string }
  | { type: 'requestTargetRemoved' }
  | { type: 'titleReviewRequested' }
  | { type: 'mapReviewRequested'; group: 'Several rows' | 'Not matched' | 'Matches two regions' }
  | { type: 'focusRequestHandled'; key: string }
  | { type: 'partDeselected'; part: ChartRef }
  | { type: 'markDraftChanged'; key: string; text: string }
  | { type: 'markSelected'; mark: SelectedMark | null }
  | { type: 'placementReported'; ids: string[] }
  | { type: 'ticksReported'; ticks: DrawnTicks }
  | { type: 'placementToolChanged'; tool: AnnotationPlacementTool | null }
  | { type: 'questionChanged'; question: DesignQuestion | null }
  | { type: 'rolesChanged'; roles: RecommendationRoles }
  | { type: 'widthChanged'; width: number }
  | { type: 'zoomChanged'; zoom: CanvasZoom }
  | { type: 'replayed' }
  | { type: 'previewYearChanged'; year: string }
  | { type: 'diagnosticsChanged'; diagnostics: DesignDiagnostic[] }
  | { type: 'tableColumnSelected'; selection: TableColumnSelection | null; field?: string }
  | { type: 'renderFailed'; message: string }
  | { type: 'renderRecovered' }
  | { type: 'dataViewChanged'; view: DataView }
  | { type: 'dataCellRevealed'; cell: RevealedCell }
  | { type: 'dataCellRevealHandled' }
  | { type: 'imageOptionsChanged'; options: ImageOptions }
  | { type: 'previewWidthChanged'; width: number }
  | { type: 'exportStarted' }
  | { type: 'exportStopped' }
  | { type: 'exportEnded'; message: string }
  | { type: 'dialogOpened'; dialog: 'import' | 'json'; importDraft?: string | null }
  | { type: 'fixPreviewed'; patch: SpecPatch }
  | { type: 'dialogClosed' }
  | {
      type: 'noticeShown';
      message: string;
      tone: EditorNoticeTone;
      body?: string;
      details?: readonly string[];
      refusal?: EditorNotice['refusal'];
      actions?: readonly EditorNoticeAction[];
      repeats?: EditorNotice['repeats'];
      socialLoss?: EditorNotice['socialLoss'];
    }
  | { type: 'noticeDismissed' }
  | { type: 'cellDraftKept'; message: string; body: string }
  | { type: 'cellDraftDismissed' }
  | { type: 'storeStopped' }
  | { type: 'storeResumed' }
  | { type: 'saveScheduled' }
  | { type: 'saveSucceeded' }
  | { type: 'saveStopped'; signedOut: boolean }
  | { type: 'saveFailed'; kind: SaveFailureKind; message: string }
  | { type: 'saveConflicted'; current: ChartMeta; location: StoreLocation }
  | { type: 'chartLockLost' }
  | { type: 'chartLockGained' }
  | { type: 'routeChanged'; route: EditorRoute };

/** One reducer per action type, each given the action already narrowed to its type. */
export type ActionReducers = {
  [Type in EditorAction['type']]: (
    state: EditorState,
    action: Extract<EditorAction, { type: Type }>,
  ) => EditorState;
};

function applyHistory(state: EditorState, history: NamedHistory): EditorState {
  // A viewer's tab never saves, so an edit there would only be lost. runOperation refuses it
  // first with a reason; this backstop also covers undo, redo and any path that skips it.
  if (history === state.history || state.access === 'viewer') return state;
  const message = history.past.at(-1)?.notice;
  const refusal = state.notice?.refusal;
  const resolved =
    refusal === true || (refusal && !chartColumns(history.present.spec).includes(refusal.column));
  const notice = resolved || state.notice?.source === 'edit' ? null : state.notice;
  // The edit actions carry no time and their dispatchers live outside this module, so the
  // first unsaved edit is stamped here. Later edits keep the earlier time.
  return {
    ...state,
    history,
    // The next drawing replaces these checks. Data has none, so a chart of the same type keeps
    // what its last drawing found, and another type starts without checks about the old one.
    diagnostics:
      deriveChartType(history.present.spec) === deriveChartType(state.history.present.spec)
        ? state.diagnostics
        : [],
    autosaveArmed: true,
    unsavedSince: state.unsavedSince ?? Date.now(),
    notice:
      message && !notice ? { source: 'edit', tone: 'info', message, actions: ['undo'] } : notice,
    requestTarget: targetAfterEdit(state.requestTarget, history.present.spec),
    selectedMark: markAfterEdit(state.selectedMark, history.present.spec),
  };
}

/** An undo or redo: the history step, with the open table column checked against the restored spec. */
function restoreHistory(state: EditorState, history: NamedHistory): EditorState {
  const next = applyHistory(state, history);
  if (next === state) return state;
  return {
    ...next,
    markedChange: null,
    changeReveal: null,
    focusRequest: null,
    tableColumn: selectionAfterHistory(next.tableColumn, history.present.spec),
    selectedPart: partAfterHistory(next.selectedPart, history.present.spec),
  };
}

function openedProject(
  state: EditorState,
  project: StudioProject,
  unavailableReason: string | null,
  assistant: AssistantRecord | null,
): EditorState {
  return {
    ...state,
    ...perChartReset(state),
    history: { past: [], present: project, future: [] },
    assistant,
    // Taking ownership reloads this chart before granting access; keep its pending search.
    findDataRequest: state.access === 'viewer' ? state.findDataRequest : null,
    autosaveArmed: false,
    storeStopped: false,
    signedOut: false,
    saveStatus: 'saved',
    conflictRevision: null,
    saveFailureKind: null,
    unsavedSince: null,
    unavailableReason,
    notice: unavailableReason
      ? { tone: 'danger', message: unavailableReason, source: 'save', kind: 'failed' }
      : null,
  };
}

/** Edits arm autosave so the provider saves the present they produce. */
const documentReducers = {
  chartOpened: (
    state,
    { project, unavailableReason = null, assistant = null, assistantUnreadable = false },
  ) => ({
    ...openedProject(state, project, unavailableReason, assistant),
    assistantUnreadable,
  }),
  outsideChartChanged: (state, { project, base, change, editor }) => {
    if (state.history.present !== base || state.unsavedSince !== null) return state;
    // An outside change replaces only the chart file; the chart's assistant record stays intact.
    return {
      ...state,
      history:
        state.access === 'viewer'
          ? { past: [], present: project, future: [] }
          : {
              ...recordOperation(state.history, project, outsideEditLabel(change, editor)),
              // Equal outside projects must still become the saved snapshot autosave tracks.
              present: project,
            },
      notice:
        state.notice?.refusal ||
        state.notice?.source === 'edit' ||
        state.notice?.source === 'conflict'
          ? null
          : state.notice,
      patch: null,
      assistantRequest: null,
      markedChange: null,
      changeReveal: null,
      focusRequest: null,
      dialog: state.dialog === 'fix' ? null : state.dialog,
      saveStatus: 'saved',
      conflictRevision: null,
      saveFailureKind: null,
      unsavedSince: null,
      autosaveArmed: false,
      tableColumn: selectionAfterHistory(state.tableColumn, project.spec),
      selectedPart: partAfterHistory(state.selectedPart, project.spec),
      requestTarget: targetAfterEdit(state.requestTarget, project.spec),
      selectedMark: markAfterEdit(state.selectedMark, project.spec),
    };
  },
  // A set finished loading: every project in the history waiting for it gets its boundaries.
  // Attached and unattached save the same text, so this is no edit: no undo step, nothing to
  // save, and the selection, dialogs and tools stay. Viewer tabs attach too, for display. A
  // project whose recipe no longer prepares stays unattached; the dispatching listener logs why.
  boundariesAttached: (state, { loaded }) => {
    const { history } = attachHistory(state.history, (id) =>
      id === loaded.id ? loaded : undefined,
    );
    return history === state.history ? state : { ...state, history };
  },
  assistantRecordChanged: (state, { record }) => {
    if (state.access === 'viewer' || state.assistant === record) return state;
    return {
      ...state,
      assistant: record,
      autosaveArmed: true,
      unsavedSince: state.unsavedSince ?? Date.now(),
    };
  },
  operationApplied: (state, { project, label, group, notice }) =>
    applyHistory(state, recordOperation(state.history, project, label, group, notice)),
  editGroupClosed: (state, { group }) => {
    const history = closeGroup(state.history, group);
    return history === state.history ? state : { ...state, history };
  },
  editGroupReopened: (state, { group }) => ({
    ...state,
    history: reopenGroup(state.history, group),
  }),
  undone: (state) => restoreHistory(state, undoHistory(state.history)),
  redone: (state) => restoreHistory(state, redoHistory(state.history)),
  proposalAccepted: (state) => ({ ...state, ...perChartReset(state), findDataRequest: null }),
  imported: (state) => ({
    ...state,
    ...perChartReset(state),
    notice:
      state.notice ??
      (state.assistant?.continuation
        ? {
            source: 'command',
            tone: 'info',
            message: 'The remaining request was set aside because its data is no longer current.',
          }
        : null),
    assistant: state.assistant?.transcript.entries.length
      ? {
          sendRows: false,
          transcript: addDivider(
            settleTranscript(state.assistant.transcript),
            crypto.randomUUID(),
            importDivider(
              state.history.past.at(-1)?.project ?? state.history.present,
              state.history.present,
            ),
          ),
        }
      : null,
    findDataRequest: null,
  }),
} satisfies Partial<ActionReducers>;

/** Opens the table column a column change targeted, when the table still shows it. */
function withChangedColumn(
  state: EditorState,
  change: { operation: OperationName; ref?: string } | null,
): EditorState {
  if (!change?.operation.startsWith('tableColumn.') || !change.ref) return state;
  const part = optionalChartRef(change.ref);
  const table = tableOf(state.history.present.spec);
  if (part?.kind !== 'column' || !table) return state;
  const index = table.columns.findIndex((column) => column.key === part.field);
  return index < 0 ? state : { ...state, tableColumn: { field: part.field, index } };
}

/** Which part of the chart the inspector is set to. Not an edit, so it never arms autosave. */
const inspectorReducers = {
  markDraftChanged: (state, { key, text }) => {
    const markDrafts = new Map(state.markDrafts);
    if (text) markDrafts.set(key, text);
    else markDrafts.delete(key);
    return { ...state, markDrafts };
  },
  findDataRequested: (state, { request }) => ({ ...state, findDataRequest: request }),
  findDataCleared: (state) => ({ ...state, findDataRequest: null }),
  assistantRequested: (state, { text, checks, reviewSizes }) => ({
    ...state,
    assistantRequest: {
      text,
      checks,
      ...(reviewSizes ? { reviewSizes } : {}),
      key: crypto.randomUUID(),
    },
  }),
  assistantSetupVisibilityChanged: (state, { visible }) =>
    state.assistantSetupVisible === visible ? state : { ...state, assistantSetupVisible: visible },
  requestTargetRemoved: (state) => ({ ...state, requestTarget: null }),
  // A reveal replaces an earlier pressed mark, which would otherwise shadow it.
  changeRevealed: (state, { reveal }) =>
    withChangedColumn(
      { ...state, changeReveal: reveal, focusRequest: null, markedChange: null },
      reveal,
    ),
  changeRevealEnded: (state, { key }) =>
    state.changeReveal?.key === key ? { ...state, changeReveal: null } : state,
  changeMarked: (state, { change }) =>
    withChangedColumn(
      {
        ...state,
        markedChange: change,
        requestTarget: partAfterHistory(optionalChartRef(change?.ref), state.history.present.spec),
        changeReveal: null,
        focusRequest: null,
        selectedPart: null,
        selectedMark: null,
      },
      change,
    ),
  // A Publish link targets the form directly. Selecting the canvas title would also
  // trigger the renderer's selection callback, which cancels pending pointer focus.
  titleReviewRequested: (state) => ({
    ...state,
    selectedPart: null,
    requestTarget: state.requestTarget?.kind === 'column' ? state.requestTarget : null,
    markedChange: null,
    changeReveal: null,
    focusRequest: { key: crypto.randomUUID(), field: 'Title' },
  }),
  mapReviewRequested: (state, { group }) => ({
    ...state,
    focusRequest: { key: crypto.randomUUID(), field: group },
  }),
  focusRequestHandled: (state, { key }) =>
    state.focusRequest?.key === key ? { ...state, focusRequest: null } : state,
  tableColumnSelected: (state, { selection, field }) => ({
    ...state,
    tableColumn: selection,
    requestTarget: selection
      ? { kind: 'column', field: selection.field }
      : state.requestTarget?.kind === 'column'
        ? null
        : state.requestTarget,
    markedChange: null,
    changeReveal: null,
    focusRequest: field ? { key: crypto.randomUUID(), field } : null,
  }),
} satisfies Partial<ActionReducers>;

const reducers: ActionReducers = {
  socialChanged: (state, { change }) => changeSocial(state, change),
  storeStopped: (state) => (state.storeStopped ? state : { ...state, storeStopped: true }),
  storeResumed: (state) =>
    state.storeStopped || state.signedOut
      ? { ...state, storeStopped: false, signedOut: false }
      : state,
  ...documentReducers,
  ...inspectorReducers,
  ...canvasReducers,
  ...partReducers,
  partSelected: (state, action) => {
    const next = partReducers.partSelected(state, action);
    return next === state && state.markedChange === null && state.changeReveal === null
      ? state
      : { ...next, markedChange: null, changeReveal: null };
  },
  // A reveal that landed while a part was selected is over once the author clears the selection.
  partDeselected: (state, action) => {
    const next = partReducers.partDeselected(state, action);
    return next === state || state.changeReveal === null ? next : { ...next, changeReveal: null };
  },
  routeChanged: (state, action) => {
    const { route } = action;
    const next = { ...canvasReducers.routeChanged(state, action), routeStep: route.name };
    const stays = route.name === 'visualize' && route.tab === state.changeReveal?.tab;
    const revealed = state.changeReveal === null || stays ? next : { ...next, changeReveal: null };
    // Outside Visualize the chart only reads, so a clicked mark has no actions left to offer.
    return route.name === 'visualize' || revealed.selectedMark === null
      ? revealed
      : { ...revealed, selectedMark: null };
  },
  ...overlayReducers,
};

/** The next state after `action`. Never mutates `state`. */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const reduce = reducers[action.type] as (state: EditorState, action: EditorAction) => EditorState;
  const next = reconcileSocial(state, reduce(state, action), action.type);
  return next.findDataRequest !== null && hasSourceColumns(next.history.present)
    ? { ...next, findDataRequest: null }
    : next;
}
