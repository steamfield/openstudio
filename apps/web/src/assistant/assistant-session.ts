/** Coordinates shared conversation state, controller resets and cached views for one chart. */
import type { ModelInfo, ProviderId } from '@openstudio/assistant/model-client';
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
import { matchesAcceptedSource } from '@openstudio/core/opendata/accepted-source';
import type { StudioProject } from '@openstudio/core/project';
import { type AssistantRecord, parseAssistantRecord } from '@openstudio/library/assistant-record';
import type { CommandDeps } from '../editor/commands/commands';
import type { ImageRender } from '../editor/commands/image-export';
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
  rowCount,
} from './import-handoff';
import type { KeyLine } from './keys/vault';
import type { MemberUsage, OrganizationTransport } from './organization';
import type { ProposedEdit } from './proposed-edit';
import { type Activity, observeReply } from './reply-activity';
import type { ReplyStatus } from './reply-status';
import type { RequestOperation } from './request-disclosure';
import { ROWS_UNAVAILABLE, rowRestriction as workspaceRowRestriction } from './row-grant';
import { type RowSharing, resolveRows } from './row-permission';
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
  suggestions?: { replyId: string; field: SuggestInput['field']; options: string[] };
  usage?: SessionUsage;
  activity?: Activity;
  readOnly: boolean;
  /** The latest suggestion run's finished candidates, kept until picked, cleared or the chart's record is replaced. */
  /** Comparisons calculated in this tab, by reply. Local ones are never saved. */
  comparisons?: ReadonlyMap<string, Comparison>;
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
  continuation?: { rows: number; columns: number };
  /** Groups to keep if this request leads to a data change. */
  cohort?: FixedCohort;
}

/** How a finished reply's request is sent again. */
export interface RetryOptions {
  /** Reverts the reply's changes first. */
  undo?: boolean;
  /** Lets this one reply read chart rows. */
  shareRows?: boolean;
}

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
  replaceRecord(record: AssistantRecord | null): void;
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
  suggestCharts(request: string, withRows?: boolean): void;
  /**
   * Replays a finished candidate's calls on the present project with `runOperations` as one undo
   * step labelled `Assistant: <title>`, then clears the candidates. Returns false on a refusal,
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
  organization?: { host: string; transport: OrganizationTransport };
  commands: CommandDeps;
  record: AssistantRecord | null;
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
  let receipt = restoreReceipt(project(), initial.continuation);
  let continuationReply: string | null = null;
  const state: SessionHost['state'] = {
    organization: undefined,
    connection: NONE_CONNECTION,
    transcript: initial.transcript,
    sendRows: initial.sendRows,
    sendImages: initial.sendImages === true,
    acceptedPublicSource: initial.acceptedPublicSource,
    continuation: receipt?.request,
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
  let imagesGranted = effectiveImages();
  let rowsAllowed = effectiveRows();
  const listeners = new Set<() => void>();
  const host: SessionHost = {
    state,
    deps,
    noneConnection: NONE_CONNECTION,
    notify,
    persistRecord,
    stop,
    nextConnectAttempt,
    observe: (controller, deliver, settled) => observeReply(host, controller, deliver, settled),
    resetConversationForSwitch,
    effectiveRows,
    rowRestriction,
    sourceAccepted: () =>
      matchesAcceptedSource(deps.commands.getState().history.present, state.acceptedPublicSource),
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
      state.sendRows = false;
      state.sendImages = false;
      state.acceptedPublicSource = undefined;
    },
    proposalImported,
    replyFinished,
  };
  const connectionController = createSessionConnection(host);
  const reply = createSessionReply(host);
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
    const rowSharing = rowState();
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
    // Stop the whole reply so an image already rendered cannot be sent after revocation.
    const sharing = effectiveImages();
    if (imagesGranted && !sharing) stop();
    imagesGranted = sharing;
    const rows = effectiveRows();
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
        sendRows: state.sendRows,
        ...(state.sendImages ? { sendImages: true } : {}),
        ...(state.acceptedPublicSource ? { acceptedPublicSource: state.acceptedPublicSource } : {}),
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

  function resetConversation(): void {
    state.conversation += 1;
    reply.reset();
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

  function replaceRecord(record: AssistantRecord | null): void {
    if (state.disposed) return;
    stop();
    state.recordVersion += 1;
    state.activeReplyId = null;
    resetConversation();
    candidatesController.reset();
    finding.endReview(true);
    const replacement = readInitialRecord(record);
    state.sendRows = replacement.sendRows;
    state.sendImages = replacement.sendImages === true;
    state.acceptedPublicSource = replacement.acceptedPublicSource;
    reply.clearContexts();
    setReceipt(restoreReceipt(project(), replacement.continuation));
    state.transcript = replacement.transcript;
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
    if (!state.running) reply.followEarlyEndingStep(deps.commands.getState());
    notify();
  }

  function rowRestriction() {
    return workspaceRowRestriction(Boolean(deps.organization), state.organization);
  }

  function rowState(grant?: boolean) {
    return resolveRows({ restriction: rowRestriction(), grant, saved: state.sendRows });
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
      state.sendImages &&
      !imageRestriction() &&
      deps.commands.getState().access !== 'viewer'
    );
  }

  function replyTarget() {
    const { connection, activeClient, disposed, running } = state;
    if (
      disposed ||
      running ||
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
    return { client: activeClient, model: connection.model, project: editor.history.present };
  }

  function setSendRows(on: boolean): void {
    if (state.disposed || view().readOnly || (on && rowRestriction()) || state.sendRows === on)
      return;
    state.sendRows = on;
    persistRecord();
    notify();
  }

  function setSendImages(on: boolean): void {
    if (state.disposed || state.sendImages === on) return;
    if (view().readOnly) return;
    if (on && imageRestriction()) return;
    state.sendImages = on;
    persistRecord();
    notify();
  }

  function startRequestedFindData(): void {
    if (state.disposed || state.running) return;
    const requested = deps.commands.getState().findDataRequest;
    if (requested && requested !== state.openingRequest) finding.findData(requested);
  }

  function replyFinished(replyId: string, recordVersion: number, revision?: DataRevision): void {
    deps.commands.dispatch({ type: 'editGroupClosed', group: assistantGroup(replyId) });
    state.checkInterruption = null;
    state.activeAbort = null;
    state.activeReplyId = null;
    state.running = false;
    void connectionController.refreshUsage();
    startRequestedFindData();
    if (state.disposed || state.recordVersion !== recordVersion) {
      if (!state.disposed) notify();
      return;
    }
    if (continuationReply === replyId) {
      const answer = state.transcript.entries.find((entry) => entry.id === replyId);
      if (completedEdit(answer)) setReceipt(undefined);
    }
    persistRecord();
    if (revision) finding.startRevision(revision, (text) => reply.reviewMessage(replyId, text));
    notify();
  }

  function setReceipt(next?: Receipt) {
    if (receipt?.request !== next?.request || next?.status === 'withdrawn')
      continuationReply = null;
    receipt = next;
    state.continuation = next?.status === 'withdrawn' ? undefined : next?.request;
  }

  function checkReceipt() {
    if (!receipt) return;
    const next = afterChartChange(receipt, project());
    if (next === receipt) return;
    const previous = state.continuation;
    if (next?.status === 'withdrawn') {
      resetConversation();
      reply.clearContexts();
    }
    setReceipt(next);
    // A new record from another tab is adopted by replaceRecord immediately after editorChanged.
    if (previous !== state.continuation)
      queueMicrotask(() => {
        if (receipt === next && deps.commands.getState().access !== 'viewer') persistRecord();
      });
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

  function retry(replyId: string, options?: RetryOptions) {
    if (state.disposed || state.running) return;
    const previous = reply.previous(replyId);
    if (!previous || (previous.context?.continuation && !canContinue())) return;
    reply.retry(previous, options);
    if (previous.context?.continuation && state.activeReplyId)
      continuationReply = state.activeReplyId;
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
      continuationReply = state.activeReplyId;
      setReceipt({ ...receipt, sent: true });
      notify();
    }
  }

  function proposalImported(before: StudioProject, brief: string[], columns: number): void {
    const current = project();
    const accepted = acceptedReceipt(current, brief, columns);
    state.acceptedPublicSource = accepted.source;
    candidatesController.reset();
    finding.reset();
    state.openingRequest = null;
    state.findingEpoch += 1;
    resetConversation();
    reply.clearContexts();
    state.transcript = addDivider(
      state.transcript,
      crypto.randomUUID(),
      `Data changed: ${rowCount(before)} to ${rowCount(current)}.`,
    );
    setReceipt(accepted.receipt);
    deps.commands.dispatch({ type: 'proposalAccepted' });
    deps.commands.navigate({ name: 'data' });
    state.sendRows = false;
    state.sendImages = false;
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
    restore: connectionController.restore,
    useOrganization: connectionController.useOrganization,
    connect: connectionController.connect,
    clearConnectError: connectionController.clearConnectError,
    forget: connectionController.forget,
    chooseModel: connectionController.chooseModel,
    setSendRows,
    setRowDefault() {},
    confirmRows() {},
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
