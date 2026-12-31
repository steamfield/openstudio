/** Coordinates shared conversation state, controller resets and cached views for one chart. */
import {
  type ModelClient,
  type ModelInfo,
  ProviderError,
  type ProviderId,
} from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import type { CompareInput, Comparison } from '@openstudio/core/assistant/compare';
import type { QueryParam } from '@openstudio/core/assistant/find-data';
import type { SuggestInput } from '@openstudio/core/assistant/suggest';
import {
  addDivider,
  emptyTranscript,
  endReply,
  type Transcript,
} from '@openstudio/core/assistant/transcript';
import { isPendingData } from '@openstudio/core/pending-data';
import type { StudioProject } from '@openstudio/core/project';
import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
} from '@openstudio/library/assistant-record';
import type { CommandDeps } from '../editor/commands/commands';
import type { ImageRender } from '../editor/commands/image-export';
import { importDivider } from '../editor/state/import-divider';
import type { SessionOwner } from '../opendata/pending-owner';
import type { FindDataRequest, FixedCohort } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';
import { endingCopy, ROWS_BLOCKED } from './assistant-copy';
import type { ChartCandidate } from './candidate-builder';
import type { DataReview, ReviewedOption } from './data-review';
import { destination } from './data-review';
import {
  acceptedReceipt,
  afterChartChange,
  completedEdit,
  type Receipt,
  restoreReceipt,
} from './import-handoff';
import type { KeyLine } from './keys/vault';
import type { MemberUsage, OrganizationTransport } from './organization';
import type { ProposedEdit } from './proposed-edit';
import { type Activity, observeReply } from './reply-activity';
import { type ReplyStatus, stopCauses } from './reply-status';
import type { RequestOperation } from './request-disclosure';
import type { openingDefault } from './row-default';
import {
  chartGrants,
  guardedClient,
  ROWS_UNAVAILABLE,
  rowDestination,
  rowRestriction as workspaceRowRestriction,
} from './row-grant';
import { matchesScope, type RowSharing, resolveRows } from './row-permission';
import { createSessionCandidates } from './session-candidates';
import { createSessionConnection } from './session-connection';
import { createSessionFindData } from './session-find-data';
import type { DataRevision, SessionHost } from './session-host';
import { assistantGroup, createSessionReply } from './session-reply';
import type { SessionUsage } from './session-usage';

/** A finished chart candidate built without editing the chart. */
export type { ChartCandidate } from './candidate-builder';

/** Whether the panel can send, and with which key and model. */
export type Connection =
  | { state: 'none' }
  | { state: 'checking'; provider: ProviderId }
  | { state: 'connected'; organization?: true; key: KeyLine; models: ModelInfo[]; model: string };

/** The next request as "See what is sent" shows it, with the key removed. */
export interface SentPreview {
  parts: { label: string; text: string }[];
  /** The next request as JSON; absent until a provider is chosen, since the body depends on it. */
  body?: string;
}

/** One find-data tool step, with its SQL when it previews or proposes a query. */
export interface FindDataStep {
  sentence: string;
  sql?: string;
  params?: QueryParam[];
}

/** A pending public-data request, its progress and the plan the author can accept. */
export interface FindDataView {
  request: FindDataRequest;
  previous?: string[];
  steps: FindDataStep[];
  running: boolean;
  proposal?: ProposedData;
  /** Setup starts open. A hidden search and a hidden result share the same request. */
  visibility?: 'open' | 'hidden';
  review?: DataReview;
  replacement?: FindDataRequest;
  draft?: string;
  pendingFollowUp?: string;
  checking?: boolean;
  reply?: string;
  /** A successful reply ended without a data plan, so the author can ask again. */
  completed?: boolean;
  error?: string;
  /** The exact refusal behind a failed data search. */
  detail?: string;
  needs?: 'opendata' | 'model' | 'send';
}

/** The workspace assistant policy and the member's last usage report. */
export interface OrganizationView {
  host: string;
  status: 'on' | 'off' | 'noModels' | 'unavailable';
  notice?: string;
  /** A failed policy refresh while the workspace connection remains usable. */
  error?: string;
  ownKeys: boolean;
  rows: boolean;
  usage?: MemberUsage;
}

/** Everything the panel renders. */
export interface AssistantView {
  organization?: OrganizationView;
  findData?: FindDataView;
  receipt?: Receipt;
  /** True while the kept connection is being restored. */
  restoring: boolean;
  connection: Connection;
  connectError?: string;
  transcript: Transcript;
  /** Goes up each time another chart's record replaces the transcript. */
  recordVersion: number;
  running: boolean;
  /** While a reply runs, what it is doing, in the author's words: "Thinking", "Retrying"… */
  progress?: ReplyProgress;
  sendRows: boolean;
  /** The row choice beside Send, and why it holds. */
  rowSharing: RowSharing;
  /**
   * Whether rendered images and SVG of this chart may go to the model now: the chart's switch is
   * on, the workspace allows rows and this tab can edit.
   */
  sendImages: boolean;
  rowRestriction?: string;
  imageRestriction?: string;
  undoReplyId?: string;
  /** What is true of each reply's edits now, by reply. Never saved. */
  replyStatus?: ReadonlyMap<string, ReplyStatus>;
  /** An edit waiting for the author's Apply or Cancel. */
  proposedEdit?: ProposedEdit;
  /** Latest limit reply whose early-ending context is still held in this conversation. */
  continueReplyId?: string;
  /** Only choices for a text field the author requested can be applied. */
  suggestions?: { replyId: string; field?: SuggestInput['field']; options: string[] };
  usage?: SessionUsage;
  activity?: Activity;
  readOnly: boolean;
  /** Comparisons calculated in this tab, by reply. Local ones are never saved. */
  comparisons?: ReadonlyMap<string, Comparison>;
  /** The latest suggestion run's finished candidates, kept until picked, cleared or the chart's record is replaced. */
  candidates?: {
    request: string;
    items: ChartCandidate[];
    running: boolean;
    building?: string;
    error?: string;
    body?: string;
    detail?: string;
    tone?: 'warning' | 'danger';
    retry?: 'tryAgain' | 'suggestAgain';
    /** This run's tokens and cost, apart from the session's. */
    usage?: SessionUsage;
  };
}

/** The running reply's status line. */
export type ReplyProgress =
  'Thinking' | 'Checking the data' | 'Working on the chart' | 'Retrying' | 'Writing a reply';

/** What the setup card submits. */
export interface ConnectInput {
  provider: ProviderId;
  key?: string;
  baseUrl?: string;
  model?: string;
  remember: boolean;
}

/** What a request is about, beyond its text. */
export interface SendContext {
  /** A Publish review may change only the selected social layouts. */
  reviewSizes?: boolean;
  selected?: string;
  checks?: readonly string[];
  /** The request finishes an accepted data change, so the reply only edits the chart. */
  continuation?: { rows: number; columns: number; reworded?: boolean };
  /** Groups to keep if this request leads to a data change. */
  cohort?: FixedCohort;
  trend?: true;
}

/** A retry can undo the previous edits or share the current rows once. */
export type RetryOptions =
  { undo?: boolean; shareRows?: false } | { undo?: false; shareRows: true };

/** The session's commands, used by the panel through `useAssistant`. */
export interface AssistantSession {
  findData(request: FindDataRequest): void;
  /** Sends the waiting request with the text the author supplied. */
  sendFindData(question: string): void;
  /** Runs the current data request again after an explicit Retry press. */
  retryFindData(): void;
  /** Leaves a revision without applying any of its data. */
  cancelDataRevision(): void;
  leaveReview(): void;
  useProposal(option?: ReviewedOption, approved?: boolean): Promise<boolean>;
  /** Rechecks the library owner and editor scope before a review can be applied. */
  reviewContextChanged(owner: SessionOwner | null): void;
  hideReview(): void;
  openReview(): void;
  editReview(text: string): void;
  confirmBrief(brief: string[]): void;
  clearContinuation(): void;
  checkReview(): Promise<void>;
  resolveReplacement(discard: boolean): void;
  reviseProposal(text: string): void;
  /** Rechecks setup for the current request without replacing its plan or sending it. */
  resumeFindData(): void;
  /** Ends the current search and clears its private rows when access is revoked. */
  openDataDisconnected(): void;
  view(): AssistantView;
  subscribe(listener: () => void): () => void;
  restore(): Promise<void>;
  /** Returns to the workspace key without deleting an own key. */
  useOrganization(): Promise<void>;
  connect(input: ConnectInput): Promise<void>;
  /** Drops the last connect error, so setup opened again starts without a stale refusal. */
  clearConnectError(): void;
  forget(): Promise<void>;
  chooseModel(id: string): void;
  setSendRows(on: boolean): void;
  /** Changes this member's default for new public-data charts on this device. */
  setRowDefault(on: boolean): void;
  /** Refreshes the switch after a different tab changed the device preference. */
  defaultsChanged(): void;
  /** Confirms the chart's saved row choice for the current destination and source. */
  confirmRows(): void;
  /**
   * Sets the chart's image and SVG sharing switch, saved with the chart for this member. Turning
   * it on is ignored while the workspace withholds rows; any change is ignored in a viewer tab.
   * Turning it off cancels renders already being shared.
   */
  setSendImages(on: boolean): void;
  send(request: string, context?: SendContext): void;
  continueReply(): void;
  stop(): void;
  /** Checks committed editor changes for an external edit or lost chart lock. */
  editorChanged(): void;
  /** Adopts an externally replaced chart record and starts a fresh native conversation. */
  replaceRecord(record: AssistantRecord | null, beforeImport?: StudioProject): void;
  /**
   * Reverts the latest reply's step. When that reply ended early, the history the next request
   * sends then says its changes were undone instead of kept.
   */
  undo(replyId: string): boolean;
  /** Restores the reply's step when it is the editor's next Redo. */
  redo(replyId: string): boolean;
  /** Applies the waiting edit after rechecking it, or drops it without an undo step. */
  resolveProposedEdit(apply: boolean): void;
  /**
   * Sends a finished reply's request again with the context it was sent with. With `undo`,
   * first reverts that reply's changes, and sends nothing when they can no longer be undone.
   * Does nothing, and undoes nothing, unless a reply could be sent now. With `shareRows`, that one
   * reply may read chart rows; the chart's saved choice doesn't change.
   */
  retry(replyId: string, options?: RetryOptions): void;
  /** The latest failed or stopped model request with the same scope a retry would use. */
  failedRequest(): { text: string; context?: SendContext } | undefined;
  /** Dismisses a reply's offer to share rows, without a request, an edit or a saved change. */
  keepRowsOff(replyId: string): void;
  applySuggestion(option: string): void;
  /** What a press would send now, without the key. */
  preview(request: string, context?: SendContext, operation?: RequestOperation): SentPreview;
  /** Compares values of the open chart in this tab, without a model. */
  compare(input: CompareInput): void;
  /**
   * Runs a candidates-mode reply against scratch copies of the present project; never touches
   * history. Ignored while running, read-only, not connected, or for an empty request.
   */
  suggestCharts(request: string): void;
  /**
   * Replays a finished candidate's calls on the present project with `runOperations` as one undo
   * step labelled `Assistant: <title>`, then hides the candidates until Undo. Returns false on a refusal,
   * whose message goes in `candidates.body`, or when there is nothing to pick.
   * Picking during a suggestion run cancels it and leaves the session idle immediately.
   */
  pickCandidate(index: number): boolean;
  /** Hides the suggestion notice while keeping any completed choices. */
  dismissCandidateError(): void;
  clearCandidates(): void;
  /**
   * Clears the transcript and the model's history so the next request starts a new conversation.
   * The chart's edits and their undo steps stay. Ignored while running or read-only.
   */
  newConversation(): void;
  dispose(): void;
}

/** What a session needs from the editor. */
export interface SessionDeps {
  /** Current export appearance. Null while theme assets are loading. */
  imageRender?(): ImageRender | null;
  /** Actual label count and paper width after a tick edit, when the chart is visible. */
  previewLabelNotice?(axis: 'x' | 'y'): string | undefined;
  organization?: { host: string; transport: OrganizationTransport };
  commands: CommandDeps;
  record: AssistantRecord | null;
  rowDefaults?: ReturnType<typeof openingDefault>;
  saveRecord(record: AssistantRecord): void;
  hostname: string;
}
export { CANDIDATES_FAILED_COPY, CANDIDATES_LIMIT_COPY } from './session-candidates';

const NONE_CONNECTION: Connection = { state: 'none' };

function readInitialRecord(record: AssistantRecord | null): AssistantRecord {
  if (record === null) return { sendRows: false, transcript: emptyTranscript() };
  try {
    return parseAssistantRecord(record);
  } catch (error) {
    console.warn('Could not read the chart assistant record.', {
      errorClass: error instanceof Error ? error.name : typeof error,
    });
    return { sendRows: false, transcript: emptyTranscript() };
  }
}

function dividerText(provider: ProviderId, model: string): string {
  return `${PROVIDERS[provider].label} · ${model}`;
}
/** Creates the framework-free assistant session for one open chart. @throws Never. */
export function createAssistantSession(deps: SessionDeps): AssistantSession {
  const initial = readInitialRecord(deps.record);
  const project = () => deps.commands.getState().history.present;
  const grants = chartGrants(deps, initial);
  let grant: boolean | undefined;
  let receipt = restoreReceipt(project(), initial.continuation);
  // Stored receipts have no destination. Only an explicit Send can share those words again.
  let receiptDestination: string | undefined;
  const state: SessionHost['state'] = {
    organization: undefined,
    connection: NONE_CONNECTION,
    transcript: initial.transcript,
    get acceptedPublicSource() {
      return grants.record.acceptedPublicSource;
    },
    continuation: receipt?.request,
    requestMode: initial.requestMode,
    running: false,
    usage: undefined,
    activity: undefined,
    activeClient: null,
    activeAbort: null,
    activeReplyId: null,
    connectAbort: null,
    connectEpoch: 0,
    conversation: 0,
    conversationModel: null,
    recordVersion: 0,
    disposed: false,
    findingEpoch: 0,
    openingRequest: null,
    checkInterruption: null,
  };
  let cachedView: AssistantView | null = null;
  let sharingFailure: { replyId: string; message: string } | undefined;
  let imagesGranted = false;
  let rowsAllowed = false;
  const listeners = new Set<() => void>();
  const host: SessionHost = {
    state,
    deps,
    noneConnection: NONE_CONNECTION,
    notify,
    persistRecord,
    stop,
    nextConnectAttempt,
    observe(controller, deliver, settled) {
      let before = project();
      return observeReply(
        host,
        controller,
        (event) => {
          if (event.type === 'change' && state.activeReplyId && !state.checkInterruption?.()) {
            // Only these tools reinterpret existing columns. Imports and enrichments need fresh consent.
            const operation = event.change.operation;
            if (operation === 'data.setColumnType' || operation === 'data.renameColumn')
              grants.followSource(rowContext(), rowContext(before));
            before = project();
          }
          deliver(event);
        },
        settled,
      );
    },
    resetConversationForSwitch,
    effectiveRows,
    rowRestriction,
    sourceAccepted: () => rowContext().verified,
    effectiveImages,
    replyTarget,
    refreshUsage: () => connectionController.refreshUsage(),
    discardRejectedKey: (provider) => connectionController.discardRejectedKey(provider),
    resumeFindData: () => finding.resumeFindData(),
    startRequestedFindData,
    disconnected() {
      state.connectEpoch += 1;
      state.connectAbort?.abort();
      state.connectAbort = null;
      state.activeClient = null;
      state.connection = NONE_CONNECTION;
      state.conversationModel = null;
      resetConversation();
      finding.modelDisconnected();
    },
    memberLeft() {
      state.activeAbort?.abort();
      candidatesController.reset();
      state.activeReplyId = null;
      clearConversation();
      grants.replace({ sendRows: false });
    },
    proposalImported,
    replyFinished,
  };
  const connectionController = createSessionConnection(host);
  const reply = createSessionReply(host, unfinishedRequest);
  const candidatesController = createSessionCandidates(host);
  const finding = createSessionFindData(host);

  function view(): AssistantView {
    const editorState = deps.commands.getState();
    const readOnly = editorState.access === 'viewer' || !finding.memberCurrent();
    const {
      progress,
      suggestions,
      continueReplyId,
      undoReplyId,
      comparisons,
      replyStatus,
      proposedEdit,
    } = reply.read(editorState);
    const rowSharing = rowState(state.running ? grant : undefined);
    const { restoring, connectError } = connectionController.read();
    const candidates = candidatesController.read();
    const findDataView = finding.read();
    if (
      cachedView !== null &&
      cachedView.organization === state.organization &&
      cachedView.restoring === restoring &&
      cachedView.connection === state.connection &&
      cachedView.connectError === connectError &&
      cachedView.transcript === state.transcript &&
      cachedView.recordVersion === state.recordVersion &&
      cachedView.running === state.running &&
      cachedView.progress === (state.running ? progress : undefined) &&
      cachedView.sendRows === rowSharing.send &&
      cachedView.rowSharing.state === rowSharing.state &&
      cachedView.rowSharing.defaultOn === rowSharing.defaultOn &&
      cachedView.rowSharing.temporary === rowSharing.temporary &&
      cachedView.rowSharing.confirm === rowSharing.confirm &&
      cachedView.rowSharing.ask === rowSharing.ask &&
      cachedView.sendImages === effectiveImages() &&
      cachedView.undoReplyId === undoReplyId &&
      cachedView.replyStatus === replyStatus &&
      cachedView.proposedEdit === proposedEdit &&
      cachedView.continueReplyId === continueReplyId &&
      cachedView.suggestions === suggestions &&
      cachedView.comparisons === comparisons &&
      cachedView.usage === state.usage &&
      cachedView.activity === (state.running ? state.activity : undefined) &&
      cachedView.readOnly === readOnly &&
      cachedView.receipt === receipt &&
      cachedView.findData === findDataView &&
      cachedView.candidates === candidates
    ) {
      return cachedView;
    }
    cachedView = {
      ...(state.organization ? { organization: state.organization } : {}),
      ...(receipt && { receipt }),
      ...(findDataView === undefined ? {} : { findData: findDataView }),
      restoring,
      connection: state.connection,
      ...(connectError === undefined ? {} : { connectError }),
      transcript: state.transcript,
      recordVersion: state.recordVersion,
      running: state.running,
      ...(state.running ? { progress } : {}),
      sendRows: rowSharing.send,
      rowSharing,
      sendImages: effectiveImages(),
      rowRestriction: rowRestriction(),
      imageRestriction: imageRestriction(),
      ...(undoReplyId === undefined ? {} : { undoReplyId }),
      ...(replyStatus && { replyStatus }),
      ...(proposedEdit && { proposedEdit }),
      ...(continueReplyId === undefined ? {} : { continueReplyId }),
      ...(suggestions === undefined ? {} : { suggestions }),
      ...(comparisons === undefined ? {} : { comparisons }),
      ...(state.usage && { usage: state.usage }),
      ...(state.running && state.activity && { activity: state.activity }),
      readOnly,
      ...(candidates === undefined ? {} : { candidates }),
    };
    return cachedView;
  }

  function notify(): void {
    if (state.disposed) return;
    if (!state.running && grants.followSource(rowContext())) persistRecord();
    // Stop the whole reply so an image already rendered cannot be sent after revocation.
    const images = effectiveImages();
    if (imagesGranted && !images) {
      state.checkInterruption?.();
      state.activeAbort?.abort(new DOMException(stopCauses.images, 'AbortError'));
      reply.rowsRevoked();
    }
    imagesGranted = images;
    const rows = effectiveRows();
    if (!state.running) grant = undefined;
    if (rowsAllowed && !rows) {
      if (candidatesController.read()?.running) stop();
      reply.rowsRevoked();
    }
    rowsAllowed = rows;
    if (candidatesController.read()?.running) state.checkInterruption?.();
    finding.sync();
    const previous = cachedView;
    const next = view();
    if (previous === next) return;
    for (const listener of listeners) listener();
  }

  function persistRecord(): void {
    if (!state.disposed && finding.memberCurrent())
      deps.saveRecord({
        ...grants.savedFields(),
        ...(state.requestMode && { requestMode: state.requestMode }),
        ...(state.continuation ? { continuation: state.continuation } : {}),
        transcript: state.transcript,
      });
  }

  function nextConnectAttempt(): { epoch: number; signal: AbortSignal } {
    state.connectAbort?.abort();
    state.connectEpoch += 1;
    const controller = new AbortController();
    state.connectAbort = controller;
    return { epoch: state.connectEpoch, signal: controller.signal };
  }

  function stop(): void {
    if (!state.running) finding.stopPending();
    state.activeAbort?.abort();
  }

  function dispose(): void {
    if (state.disposed) return;
    stop();
    const replyId = state.activeReplyId;
    if (replyId !== null) {
      if (
        state.transcript.entries.some(
          (entry) =>
            entry.role === 'assistant' && entry.id === replyId && entry.status === 'running',
        )
      ) {
        state.transcript = endReply(
          state.transcript,
          replyId,
          'stopped',
          endingCopy({ kind: 'stopped' }, 'openrouter'),
        );
      }
      state.running = false;
      persistRecord();
    }
    finding.reset();
    state.disposed = true;
    state.checkInterruption = null;
    state.connectEpoch += 1;
    state.connectAbort?.abort();
    state.connectAbort = null;
  }

  function resetConversation(keepComparisons = false): void {
    state.conversation += 1;
    reply.reset(keepComparisons);
    state.usage = undefined;
    state.activity = undefined;
  }

  function resetConversationForSwitch(
    provider: ProviderId,
    model: string,
    withDivider: boolean,
  ): void {
    resetConversation();
    if (withDivider) {
      state.transcript = addDivider(
        state.transcript,
        crypto.randomUUID(),
        dividerText(provider, model),
      );
      persistRecord();
    }
  }

  function replaceRecord(record: AssistantRecord | null, beforeImport?: StudioProject): void {
    if (state.disposed) return;
    stop();
    state.recordVersion += 1;
    state.activeReplyId = null;
    state.running = false;
    resetConversation(!!beforeImport);
    candidatesController.reset();
    finding.endReview(true);
    const replacement = readInitialRecord(record);
    grants.replace(replacement, beforeImport);
    reply.clearContexts();
    receiptDestination = undefined;
    setReceipt(restoreReceipt(project(), replacement.continuation));
    state.requestMode = replacement.requestMode;
    state.transcript = replacement.transcript;
    const last = state.transcript.entries.at(-1);
    if (beforeImport && last?.role === 'divider')
      reply.recordImport(last.id, last.text, beforeImport, project());
    notify();
  }

  function clearConversation(): void {
    resetConversation();
    reply.clearContexts();
    setReceipt(undefined);
    state.transcript = emptyTranscript();
    state.recordVersion += 1;
  }

  function newConversation(): void {
    if (state.disposed || state.running || view().readOnly) return;
    finding.cancelRevision();
    clearConversation();
    persistRecord();
    notify();
  }

  function editorChanged(): void {
    if (state.disposed) return;
    if (grants.edited(isPendingData(project()) && finding.memberCurrent(), project()))
      persistRecord();
    const requested = deps.commands.getState().findDataRequest;
    if (state.openingRequest && requested === null) {
      state.openingRequest = null;
      if (finding.read()?.proposal) finding.hideReview();
      else {
        stop();
        finding.reset();
      }
    }
    if (requested && requested !== state.openingRequest) {
      if (state.running) stop();
      else finding.findData(requested);
    }
    state.checkInterruption?.();
    finding.editorChanged();
    checkReceipt();
    if (!state.running) reply.followHistory(deps.commands.getState());
    notify();
  }

  function rowRestriction() {
    return workspaceRowRestriction(Boolean(deps.organization), state.organization);
  }

  function rowContext(current = project(), once?: boolean) {
    return grants.context(current, state.connection, rowRestriction(), once);
  }

  function rowState(once?: boolean): RowSharing {
    const allowed = finding.memberCurrent() && deps.commands.getState().access !== 'viewer';
    const context = rowContext(project(), allowed ? once : false);
    const rows = resolveRows(context);
    return {
      ...rows,
      local: !deps.organization,
      ask: grants.ask && allowed && !rows.send && !context.policy,
      canDefault: !!deps.rowDefaults && allowed,
    };
  }

  function defaultsChanged() {
    grants.refreshDefault();
    notify();
  }

  function setRowDefault(on: boolean) {
    if (state.disposed || view().readOnly || !deps.rowDefaults) return;
    const target = rowDestination(state.connection);
    if (on && (!target || rowRestriction())) return;
    deps.rowDefaults.write(on ? target : undefined);
    defaultsChanged();
  }

  function effectiveRows(grant?: boolean): boolean {
    return rowState(grant).send;
  }

  function imageRestriction(): string | undefined {
    const restriction = rowRestriction();
    if (restriction === ROWS_UNAVAILABLE)
      return 'Image sharing is paused until workspace settings are available. Reopen the assistant to try again.';
    if (restriction === ROWS_BLOCKED)
      return 'Workspace settings block chart images because they can reveal row values.';
    return restriction;
  }

  function effectiveImages(): boolean {
    return (
      !state.disposed &&
      grants.record.sendImages === true &&
      matchesScope(grants.record.imageScope, rowContext()) &&
      finding.memberCurrent() &&
      !imageRestriction() &&
      deps.commands.getState().access !== 'viewer'
    );
  }

  function replyTarget(resumeId?: string) {
    const { connection, activeClient, disposed, running } = state;
    if (
      disposed ||
      (running && resumeId !== state.activeReplyId) ||
      connection.state !== 'connected' ||
      !connection.model ||
      !activeClient
    )
      return;
    const editor = deps.commands.getState();
    const search = finding.read();
    if (
      editor.access === 'viewer' ||
      !finding.memberCurrent() ||
      ((search?.request.revision || search?.proposal) && search.visibility !== 'hidden') ||
      search?.running ||
      search?.replacement
    )
      return;
    const current = editor.history.present;
    const rows = effectiveRows(grant);
    const images = effectiveImages();
    const once = grant === true;
    const source = rows ? rowContext().source : undefined;
    if (!rows && !images)
      return { client: activeClient, model: connection.model, project: current };
    const client = sharingClient(activeClient, rows, images, once, source);
    return { client, model: connection.model, project: current };
  }

  function sharingClient(
    activeClient: ModelClient,
    rows: boolean,
    images: boolean,
    once: boolean,
    source?: string,
  ) {
    let sent = false;
    return guardedClient(activeClient, async (signal) => {
      const allowed = await connectionController.sharingAllowed(signal);
      if (signal.aborted) return false;
      const choice =
        allowed === true ? await savedChoiceCurrent(rows && !once, images, signal) : allowed;
      if (signal.aborted) return false;
      if (choice === 'unavailable') {
        const setting =
          allowed === 'unavailable' ? 'workspace’s sharing settings' : 'chart’s sharing choice';
        const outcome = sent ? 'the reply stopped' : 'nothing was sent';
        const message = `Couldn’t check this ${setting}, so ${outcome}. Try again.`;
        if (state.activeReplyId) sharingFailure = { replyId: state.activeReplyId, message };
        throw new ProviderError('organization', activeClient.provider, message);
      }
      if (!choice) {
        stop();
        return false;
      }
      // An edit reply tracks its own operations in checkInterruption.
      // Suggestions always use the snapshot they started with.
      const followsOwnEdits = state.activeReplyId !== null;
      sent =
        !state.checkInterruption?.() &&
        finding.memberCurrent() &&
        (!rows || (effectiveRows(grant) && (followsOwnEdits || source === rowContext().source))) &&
        (!images || effectiveImages());
      return sent;
    });
  }

  async function savedChoiceCurrent(rows: boolean, images: boolean, signal: AbortSignal) {
    const open = deps.commands.chart;
    if (!open?.isOpen || (!rows && !images)) return true;
    let latest: AssistantRecord | null;
    try {
      latest = await open.store.getAssistant(open.id);
    } catch (cause) {
      // An unreadable record grants nothing, the same as none.
      if (!(cause instanceof AssistantRecordError)) {
        console.warn('Could not check sharing permissions.', {
          errorClass: cause instanceof Error ? cause.name : typeof cause,
        });
        return 'unavailable';
      }
      latest = null;
    }
    if (signal.aborted) return false;
    const context = rowContext();
    const unsaved = deps.commands.getState().unsavedSince !== null;
    const rowChanged =
      rows && !(grants.pendingRows && unsaved) && !grants.savedRows(latest?.rowScope, context);
    const imageChanged =
      images &&
      !(grants.pendingImages && unsaved) &&
      !grants.savedImages(latest?.imageScope, context);
    if (!rowChanged && !imageChanged) return true;
    // A later autosave of this request must not restore a permission revoked in another tab.
    if (rowChanged) setSendRows(false);
    if (imageChanged) setSendImages(false);
    return false;
  }

  function setSendRows(on: boolean): void {
    if (state.disposed || view().readOnly || (on && rowRestriction())) return;
    if (!grants.choose(rowContext(), 'rows', on)) return;
    persistRecord();
    notify();
  }

  function setSendImages(on: boolean): void {
    if (state.disposed || view().readOnly || (on && imageRestriction())) return;
    if (!grants.choose(rowContext(), 'images', on)) return;
    persistRecord();
    notify();
  }

  function startRequestedFindData(): void {
    if (state.disposed || state.running) return;
    const requested = deps.commands.getState().findDataRequest;
    if (requested && requested !== state.openingRequest) finding.findData(requested);
  }

  function replyFinished(replyId: string, recordVersion: number, revision?: DataRevision): void {
    state.checkInterruption = null;
    state.activeAbort = null;
    state.activeReplyId = null;
    state.running = false;
    deps.commands.dispatch({ type: 'editGroupClosed', group: assistantGroup(replyId) });
    void connectionController.refreshUsage();
    startRequestedFindData();
    if (state.disposed || state.recordVersion !== recordVersion) {
      if (!state.disposed) notify();
      return;
    }
    if (sharingFailure?.replyId === replyId) {
      state.transcript = endReply(state.transcript, replyId, 'failed', sharingFailure.message, {
        retryable: true,
      });
      sharingFailure = undefined;
    }
    completeContinuation(replyId);
    persistRecord();
    if (revision) finding.startRevision(revision, (text) => reply.reviewMessage(replyId, text));
    notify();
  }

  function completeContinuation(replyId: string) {
    if (state.requestMode?.kind !== 'continuation' || state.requestMode.replyId !== replyId) return;
    const answer = state.transcript.entries.find((entry) => entry.id === replyId);
    if (state.continuation && completedEdit(answer, state.continuation.brief))
      setReceipt(undefined);
  }

  function setReceipt(next?: Receipt) {
    receipt = next;
    state.continuation = next?.status === 'withdrawn' ? undefined : next?.request;
  }

  function checkReceipt() {
    if (!receipt) return;
    const next = afterChartChange(receipt, project());
    if (next === receipt) return;
    const previous = state.continuation;
    // A reply that reinterprets a column retires the receipt without interrupting itself.
    if (next?.status === 'withdrawn' && (!state.activeReplyId || state.checkInterruption?.())) {
      resetConversation(true);
    }
    setReceipt(next);
    if (previous !== state.continuation && deps.commands.getState().access !== 'viewer')
      persistRecord();
  }

  function clearContinuation() {
    if (state.disposed || state.running || view().readOnly) return;
    setReceipt(undefined);
    persistRecord();
    notify();
  }

  function canContinue() {
    finding.sync();
    checkReceipt();
    return state.continuation && destination(state.connection, state.organization);
  }

  function unfinishedRequest(request: string, context?: SendContext) {
    if (!receipt || receipt.sent || !receiptDestination || context?.reviewSizes) return;
    if (context?.continuation && !context.continuation.reworded) return;
    if (canContinue() !== receiptDestination) return;
    const brief = state.continuation?.brief.join('\n\n').trim();
    return brief && !request.includes(brief) ? brief : undefined;
  }

  function retry(replyId: string, options?: RetryOptions) {
    if (state.disposed || state.running) return;
    const previous = reply.previous(replyId);
    if (!previous || (previous.context?.continuation && !canContinue())) return;
    grant = options?.shareRows || undefined;
    reply.retry(previous, options);
    if (!state.running) grant = undefined;
  }

  function sendContext(request: string, context?: SendContext) {
    const id = request.trim() === 'Continue' && view().continueReplyId;
    return id ? reply.previous(id)?.context : context;
  }

  function send(request: string, supplied?: SendContext) {
    if (state.disposed || state.running) return;
    const context = sendContext(request, supplied);
    if (context?.continuation && !canContinue()) return;
    reply.send(request, context);
    if (context?.continuation && receipt && state.activeReplyId) {
      setReceipt({ ...receipt, sent: true });
      notify();
    }
  }

  function proposalImported(before: StudioProject, brief: string[], columns: number): void {
    const current = project();
    const accepted = acceptedReceipt(current, brief, columns);
    grants.accept(
      rowContext(before),
      current,
      !!finding.read()?.request.revision,
      isPendingData(before),
    );
    candidatesController.reset();
    finding.reset();
    state.openingRequest = null;
    state.findingEpoch += 1;
    resetConversation(true);
    const id = crypto.randomUUID();
    const text = importDivider(before, current);
    reply.recordImport(id, text, before, current);
    state.transcript = addDivider(state.transcript, id, text);
    receiptDestination = destination(state.connection, state.organization);
    setReceipt(accepted.receipt);
    deps.commands.dispatch({ type: 'proposalAccepted' });
    deps.commands.navigate({ name: 'data' });

    persistRecord();
    notify();
  }

  return {
    findData: finding.findData,
    sendFindData: finding.sendFindData,
    retryFindData: finding.retryFindData,
    cancelDataRevision: () => finding.cancelRevision(),
    leaveReview: () => finding.cancelRevision(true),
    useProposal: finding.useProposal,
    reviewContextChanged: finding.reviewContextChanged,
    hideReview: finding.hideReview,
    openReview: finding.openReview,
    editReview: finding.editReview,
    confirmBrief: finding.confirmBrief,
    clearContinuation,
    resolveReplacement: finding.resolveReplacement,
    checkReview: finding.checkReview,
    reviseProposal: finding.reviseProposal,
    resumeFindData: finding.resumeFindData,
    openDataDisconnected: finding.openDataDisconnected,
    view,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore() {
      grants.open();
      return connectionController.restore();
    },
    useOrganization: connectionController.useOrganization,
    connect: connectionController.connect,
    clearConnectError: connectionController.clearConnectError,
    forget: connectionController.forget,
    chooseModel: connectionController.chooseModel,
    setSendRows,
    setRowDefault,
    defaultsChanged,
    confirmRows: () => setSendRows(true),
    setSendImages,
    send,
    continueReply() {
      if (view().continueReplyId) send('Continue');
    },
    stop,
    editorChanged,
    replaceRecord,
    undo: reply.undo,
    redo: reply.redo,
    resolveProposedEdit: reply.resolveProposedEdit,
    retry,
    failedRequest() {
      const last = state.transcript.entries.at(-1);
      const answer =
        last?.role === 'divider'
          ? state.transcript.entries.findLast((entry) => entry.role === 'assistant')
          : last;
      if (answer?.role !== 'assistant') return;
      if (answer.status === 'limit') {
        if (view().continueReplyId) return;
      } else if (
        answer !== last ||
        !['failed', 'providerError', 'refused', 'stopped'].includes(answer.status)
      )
        return;
      const previous = reply.previous(answer.id);
      if (!previous || (previous.context?.continuation && !state.continuation)) return;
      return { text: previous.request.text, context: previous.context };
    },
    keepRowsOff: reply.keepRowsOff,
    applySuggestion: reply.applySuggestion,
    preview(request, context, operation = 'edit') {
      if (operation === 'edit') return reply.preview(request, sendContext(request, context));
      if (operation === 'suggest') return candidatesController.preview(request);
      return finding.preview(request);
    },
    compare: reply.compare,
    suggestCharts: candidatesController.suggestCharts,
    pickCandidate: candidatesController.pickCandidate,
    dismissCandidateError: candidatesController.dismissCandidateError,
    clearCandidates: candidatesController.clearCandidates,
    newConversation,
    dispose,
  };
}
