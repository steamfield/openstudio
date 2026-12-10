/**
 * The assistant session for one open chart: connection, replies against the editor, chart
 * candidates built on scratch copies, and the stored record.
 */

import {
  type ReplyEnding,
  type ReplyEvent,
  type ReplyResult,
  runReply,
  SYSTEM_PROMPT,
} from '@openstudio/assistant/loop';
import {
  type ModelClient,
  type ModelInfo,
  type NativeMessage,
  ProviderError,
  type ProviderId,
} from '@openstudio/assistant/model-client';
import { createModelClient, PROVIDERS } from '@openstudio/assistant/providers';
import { createProxyClient } from '@openstudio/assistant/proxy-client';
import type { OrganizationAssistant } from '@openstudio/assistant/proxy-wire';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute-schema';
import type { QueryParam } from '@openstudio/core/assistant/find-data';
import { pickedCandidateLabel } from '@openstudio/core/assistant/labels';
import { SUGGEST_TOOL, type SuggestInput } from '@openstudio/core/assistant/suggest';
import { editorAssistantTools } from '@openstudio/core/assistant/tools';
import {
  addDivider,
  addReplyChange,
  addRequest,
  appendReplyText,
  emptyTranscript,
  endReply,
  type ReplyChange,
  startReply,
  type Transcript,
  type TranscriptEntry,
} from '@openstudio/core/assistant/transcript';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import { type AssistantRecord, parseAssistantRecord } from '@openstudio/library/assistant-record';
import type { CommandDeps } from '../editor/commands/commands';
import {
  type AssistantReply,
  applyAssistantCall,
  applyOperationResult,
  applyWithNotice,
  loadBoundariesForAssistant,
  runOperations,
} from '../editor/commands/run-operation';
import type { EditorState } from '../editor/state/state';
import { datasetPageUrl, OpenDataError } from '../opendata/client';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import type { FindDataRequest } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';
import {
  connectCopy,
  endingCopy,
  endingDetail,
  findDataEndingCopy,
  UNEXPECTED_REPLY_COPY,
  UNEXPECTED_STOP_COPY,
} from './assistant-copy';
import { buildSentPreview, buildTurnMessage } from './assistant-preview';
import {
  type CandidateBuilder,
  type ChartCandidate,
  createCandidateBuilder,
} from './candidate-builder';
import { createFindDataRun } from './find-data-run';
import { announceKeyChange } from './key-present';
import {
  forgetKey,
  forgetOpenDataKey,
  getKey,
  getOpenDataKey,
  type KeptKey,
  type KeyLine,
  KeyStorageError,
  keepKey,
  keepOpenDataKey,
  keyLines,
} from './keys/vault';
import { readModelChoice, writeModelChoice } from './model-choice';
import {
  type MemberUsage,
  modelProvider,
  type OrganizationTransport,
  organizationModels,
  readOrganization,
  readOrganizationModel,
  readUsage,
  writeOrganizationModel,
} from './organization';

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
  steps: FindDataStep[];
  running: boolean;
  proposal?: ProposedData;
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

/** Describes the policy independently of the connection it may allow. */
function organizationPolicy(
  host: string,
  config: OrganizationAssistant,
  usage?: MemberUsage,
): OrganizationView {
  const status = !config.enabled ? 'off' : config.models.length ? 'on' : 'noModels';
  return {
    host,
    status,
    ownKeys: config.ownKeys,
    rows: config.sendRows,
    ...(usage ? { usage } : {}),
    ...(status === 'off'
      ? { notice: 'The assistant is turned off for this workspace. Ask an admin to turn it on.' }
      : status === 'noModels'
        ? { notice: "This workspace's assistant has no models yet. Ask an admin to add one." }
        : {}),
  };
}

/** Everything the panel renders. */
export interface AssistantView {
  organization?: OrganizationView;
  findData?: FindDataView;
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
  undoReplyId?: string;
  /** Latest limit reply whose early-ending context is still held in this conversation. */
  continueReplyId?: string;
  suggestions?: { replyId: string; field: SuggestInput['field']; options: string[] };
  costUsd?: number;
  readOnly: boolean;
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
  };
}

/** The running reply's status line. */
export type ReplyProgress = 'Thinking' | 'Checking the data' | 'Working on the chart' | 'Retrying';

/** The status after a tool call settles; the model is reading its result next. */
function progressAfterTool(name: string, ok: boolean): ReplyProgress {
  if (!ok) return 'Retrying';
  if (name === COMPUTE_TOOL.name) return 'Checking the data';
  if (name === SUGGEST_TOOL.name) return 'Thinking';
  return 'Working on the chart';
}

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
  selected?: string;
  checks?: readonly string[];
}

/** The session's commands, used by the panel through `useAssistant`. */
export interface AssistantSession {
  findData(request: FindDataRequest): void;
  /** Sends the waiting request with the text the author supplied. */
  sendFindData(question: string): void;
  /** Runs the current data request again after an explicit Retry press. */
  retryFindData(): void;
  useProposal(): Promise<boolean>;
  reviseProposal(text: string): void;
  connectOpenData(key: string, remember: boolean): Promise<void>;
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
  send(request: string, context?: SendContext): void;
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
  /**
   * Sends a finished reply's request again with the context it was sent with. With `undo`,
   * first reverts that reply's changes, and sends nothing when they can no longer be undone.
   * Does nothing, and undoes nothing, unless a reply could be sent now.
   */
  retry(replyId: string, options?: { undo?: boolean }): void;
  applySuggestion(option: string): void;
  preview(request: string, context?: SendContext): SentPreview;
  /**
   * Runs a candidates-mode reply against scratch copies of the present project; never touches
   * history. Ignored while running, read-only, not connected, or for an empty request.
   */
  suggestCharts(request: string): void;
  /**
   * Replays a finished candidate's calls on the present project with `runOperations` as one undo
   * step labelled `Assistant: <title>`, then clears the candidates. Returns false on a refusal,
   * whose message goes in `candidates.body`, or when there is nothing to pick.
   * Picking during a suggestion run cancels it and leaves the session idle immediately.
   */
  pickCandidate(index: number): boolean;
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
  organization?: { host: string; transport: OrganizationTransport };
  commands: CommandDeps;
  record: AssistantRecord | null;
  saveRecord(record: AssistantRecord): void;
  hostname: string;
}

interface UndoTarget {
  replyId: string;
  present: StudioProject;
  beforeProject: StudioProject;
  pastLength: number;
}

const ASSISTANT_GROUP_PREFIX = 'assistant:';
const NONE_CONNECTION: Connection = { state: 'none' };

const ownKeyHosts = new Set<string>();
const organizationChoices = new Map<string, string>();

// Remembers the tab's last connected provider and model across chart switches in memory only.
let lastChoice: { provider: ProviderId; model?: string } | null = null;

function assistantGroup(replyId: string): string {
  return `${ASSISTANT_GROUP_PREFIX}${replyId}`;
}

function dividerText(provider: ProviderId, model: string): string {
  return `${PROVIDERS[provider].label} · ${model}`;
}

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

/** Shown when a suggestion run hits any of its limits; candidates never enter history, so there is nothing to undo or continue. */
export const CANDIDATES_LIMIT_COPY =
  'The assistant reached its limit before finishing. Only the charts it finished are shown.';
/** Plain title for a crashed or failed suggestion run; model-facing text belongs in Details. */
export const CANDIDATES_FAILED_COPY = "Couldn't suggest charts";
const CANDIDATES_UNCHANGED_COPY = 'Your chart is unchanged.';
const CANDIDATE_REFUSED_COPY = 'This suggestion no longer fits the data';

/** A stopped run keeps its finished candidates without showing an error. */
function candidatesEndingCopy(ending: ReplyEnding, provider: ProviderId): string | undefined {
  if (ending.kind === 'stopped') return undefined;
  if (ending.kind === 'limit') return CANDIDATES_LIMIT_COPY;
  if (ending.kind === 'failed') return CANDIDATES_FAILED_COPY;
  return endingCopy(ending, provider);
}

function suggestionOperation(field: SuggestInput['field'], option: string): TypedOperationCall {
  if (field === 'alt') return { name: 'text.setAltText', input: { text: option } };
  const key = field === 'description' ? 'subtitle' : field === 'note' ? 'footer' : 'title';
  return { name: 'text.set', input: { key, text: option } };
}

/** The client and the exact text a reply sent, kept so an early ending can be put in history. */
interface ReplyExchange {
  client: ModelClient;
  request: string;
}

/** Why a reply ended early, as the model reads it in the next request's history. */
function endingReason(ending: Exclude<ReplyEnding, { kind: 'done' }>): string {
  switch (ending.kind) {
    case 'failed':
      return `${ending.operation} kept failing; its last error was: ${ending.message}`;
    case 'limit':
      return `it reached the ${ending.which} limit`;
    case 'stopped':
      return 'the author stopped it';
    case 'refused':
      return 'the model declined it';
    case 'providerError':
      return `the provider returned an error (${ending.error.kind})`;
    case 'hostEnded':
      return `${ending.tool} needs the author: ${ending.message}`;
  }
}

/** What happened to an early-ended reply's changes after it ended. */
type EarlyChangesOutcome = 'kept' | 'undone';

/** The assistant message that stands in history for a reply that ended early. */
function earlyEndingNote(
  reason: string,
  changes: readonly ReplyChange[],
  outcome: EarlyChangesOutcome,
): string {
  const labels = changes.map((change) => change.label).join('; ');
  const fate = !changes.length
    ? 'No changes were applied.'
    : outcome === 'kept'
      ? `These changes were applied and kept: ${labels}.`
      : `These changes were applied, then the author undid them: ${labels}.`;
  return `[This reply ended before it finished: ${reason}. ${fate}]`;
}

/**
 * The latest early-ending note in history, kept so undoing or redoing its reply's step, from
 * the chat or the editor, can rewrite it. `step` is null when the reply recorded no step.
 */
interface EarlyEndingRecord {
  replyId: string;
  message: NativeMessage;
  client: ModelClient;
  reason: string;
  changes: readonly ReplyChange[];
  outcome: EarlyChangesOutcome;
  step: UndoTarget | null;
}

function mergeModels(
  provider: ProviderId,
  listed: readonly ModelInfo[],
  preferred?: string,
): { models: ModelInfo[]; model: string } {
  const choice =
    preferred ||
    (lastChoice?.provider === provider ? lastChoice.model : undefined) ||
    readModelChoice(provider);
  const models = [...listed];
  if (provider === 'custom' && choice && !models.some((entry) => entry.id === choice)) {
    models.unshift({ id: choice, label: choice, tested: false });
  }
  if (!models.length) {
    for (const id of PROVIDERS[provider].testedModels) {
      models.push({ id, label: id, tested: true });
    }
  }
  return { models, model: models.some((entry) => entry.id === choice) ? (choice ?? '') : '' };
}

async function resolveRestoreModels(
  client: ModelClient,
  kept: KeptKey,
  signal: AbortSignal,
): Promise<{ models: ModelInfo[]; model: string }> {
  const preferred = lastChoice?.provider === kept.provider ? lastChoice.model : undefined;
  try {
    return mergeModels(kept.provider, await client.listModels(signal), preferred);
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof ProviderError && error.kind === 'auth') throw error;
    const fallback = mergeModels(kept.provider, [], preferred);
    if (fallback.models.length) return fallback;
    throw error;
  }
}

async function announceVaultSessionState(): Promise<void> {
  const lines = await keyLines();
  announceKeyChange(lines.some((line) => !line.remembered));
}

async function firstKeptKey(): Promise<KeptKey | null> {
  const lines = await keyLines();
  const ordered =
    lastChoice !== null
      ? [
          ...lines.filter((line) => line.provider === lastChoice?.provider),
          ...lines.filter((line) => line.provider !== lastChoice?.provider),
        ]
      : lines;
  for (const line of ordered) {
    const kept = await getKey(line.provider);
    if (kept) return kept;
  }
  return null;
}

function undoTargetForReply(
  state: EditorState,
  reply: AssistantReply,
  beforeReplyProject: StudioProject,
): UndoTarget | null {
  const { history } = state;
  if (
    !reply.recorded ||
    history.group !== assistantGroup(reply.id) ||
    history.past.length === 0 ||
    history.past.at(-1)?.project !== beforeReplyProject
  ) {
    return null;
  }
  return {
    replyId: reply.id,
    present: history.present,
    beforeProject: beforeReplyProject,
    pastLength: history.past.length,
  };
}

function isUndoTargetCurrent(target: UndoTarget | null, state: EditorState): target is UndoTarget {
  if (!target || state.access === 'viewer') return false;
  const { history } = state;
  return (
    history.present === target.present &&
    history.past.length > 0 &&
    history.past.length === target.pastLength &&
    history.past.at(-1)?.project === target.beforeProject
  );
}

/** Whether the editor's history sits one Undo before `target`'s step, with that step next to redo. */
function isUndoTargetUndone(target: UndoTarget, state: EditorState): boolean {
  const { history } = state;
  return (
    history.present === target.beforeProject &&
    history.past.length === target.pastLength - 1 &&
    history.future[0]?.project === target.present
  );
}

/**
 * Creates the framework-free assistant session for one open chart.
 * @throws Never.
 */
export function createAssistantSession(deps: SessionDeps): AssistantSession {
  const initial = readInitialRecord(deps.record);
  let organization: OrganizationView | undefined;
  let organizationConfig: OrganizationAssistant | undefined;
  let connection: Connection = NONE_CONNECTION;
  let connectError: string | undefined;
  let transcript: Transcript = initial.transcript;
  let sendRows = initial.sendRows;
  let running = false;
  let progress: ReplyProgress = 'Thinking';
  let restoring = false;
  let suggestions: AssistantView['suggestions'];
  let candidates: AssistantView['candidates'];
  let findDataView: FindDataView | undefined;
  let findDataRun: ReturnType<typeof createFindDataRun> | undefined;
  let openingRequest: FindDataRequest | null = null;
  let findingEpoch = 0;
  let findDataWaitingForOwner = false;
  let costUsd: number | undefined;
  let activeClient: ModelClient | null = null;
  let nativeMessages: NativeMessage[] = [];
  let undoTarget: UndoTarget | null = null;
  let earlyEnding: EarlyEndingRecord | null = null;
  // Each reply's send context, so a retry keeps the publish checks the transcript doesn't store.
  const sentContexts = new Map<string, SendContext | undefined>();
  let activeAbort: AbortController | null = null;
  let connectAbort: AbortController | null = null;
  let connectEpoch = 0;
  let checkInterruption: (() => boolean) | null = null;
  let activeReplyId: string | null = null;
  let conversation = 0;
  // The provider and model the native history belongs to; it outlives an auth reset so the
  // next connect still knows whether it starts a new conversation.
  let conversationModel: { provider: ProviderId; model: string } | null = null;
  let recordVersion = 0;
  let disposed = false;
  let cachedView: AssistantView | null = null;
  const listeners = new Set<() => void>();

  function view(): AssistantView {
    const editorState = deps.commands.getState();
    const readOnly = editorState.access === 'viewer';
    const latestReply = transcript.entries.findLast((entry) => entry.role === 'assistant');
    const continueReplyId =
      !running && latestReply?.status === 'limit' && earlyEnding?.replyId === latestReply.id
        ? latestReply.id
        : undefined;
    const undoReplyId =
      !running && isUndoTargetCurrent(undoTarget, editorState) ? undoTarget.replyId : undefined;
    if (
      cachedView !== null &&
      cachedView.organization === organization &&
      cachedView.restoring === restoring &&
      cachedView.connection === connection &&
      cachedView.connectError === connectError &&
      cachedView.transcript === transcript &&
      cachedView.recordVersion === recordVersion &&
      cachedView.running === running &&
      cachedView.progress === (running ? progress : undefined) &&
      cachedView.sendRows === effectiveRows() &&
      cachedView.undoReplyId === undoReplyId &&
      cachedView.continueReplyId === continueReplyId &&
      cachedView.suggestions === suggestions &&
      cachedView.costUsd === costUsd &&
      cachedView.readOnly === readOnly &&
      cachedView.findData === findDataView &&
      cachedView.candidates === candidates
    ) {
      return cachedView;
    }
    cachedView = {
      ...(organization ? { organization } : {}),
      ...(findDataView === undefined ? {} : { findData: findDataView }),
      restoring,
      connection,
      ...(connectError === undefined ? {} : { connectError }),
      transcript,
      recordVersion,
      running,
      ...(running ? { progress } : {}),
      sendRows: effectiveRows(),
      ...(undoReplyId === undefined ? {} : { undoReplyId }),
      ...(continueReplyId === undefined ? {} : { continueReplyId }),
      ...(suggestions === undefined ? {} : { suggestions }),
      ...(costUsd === undefined ? {} : { costUsd }),
      readOnly,
      ...(candidates === undefined ? {} : { candidates }),
    };
    return cachedView;
  }

  function notify(): void {
    if (disposed) return;
    const previous = cachedView;
    const next = view();
    if (previous === next) return;
    for (const listener of listeners) listener();
  }

  function persistRecord(): void {
    if (!disposed) deps.saveRecord({ sendRows, transcript });
  }

  function nextConnectAttempt(): { epoch: number; signal: AbortSignal } {
    connectAbort?.abort();
    connectEpoch += 1;
    const controller = new AbortController();
    connectAbort = controller;
    return { epoch: connectEpoch, signal: controller.signal };
  }

  function stop(): void {
    activeAbort?.abort();
  }

  function dispose(): void {
    if (disposed) return;
    stop();
    if (activeReplyId !== null) {
      // A settled reply may still be removing a rejected key. Preserve its final ending.
      if (
        transcript.entries.some(
          (entry) =>
            entry.role === 'assistant' && entry.id === activeReplyId && entry.status === 'running',
        )
      ) {
        // The stopped copy names no provider, so any id gives the same sentence.
        transcript = endReply(
          transcript,
          activeReplyId,
          'stopped',
          endingCopy({ kind: 'stopped' }, 'openrouter'),
        );
      }
      running = false;
      persistRecord();
    }
    disposed = true;
    checkInterruption = null;
    connectEpoch += 1;
    connectAbort?.abort();
    connectAbort = null;
  }

  function logConnectionFailure(error: unknown, provider: ProviderId): void {
    if (error instanceof ProviderError || error instanceof KeyStorageError) return;
    console.error('Assistant connect failed unexpectedly.', {
      provider,
      errorClass: error instanceof Error ? error.name : typeof error,
    });
  }

  function failConnection(error: unknown, provider: ProviderId, baseUrl?: string): void {
    logConnectionFailure(error, provider);
    activeClient = null;
    connection = NONE_CONNECTION;
    connectError = connectCopy(error, provider, baseUrl);
  }

  function resetConversation(): void {
    conversation += 1;
    nativeMessages = [];
    earlyEnding = null;
    costUsd = undefined;
    suggestions = undefined;
    undoTarget = null;
  }

  function resetConversationForSwitch(
    provider: ProviderId,
    model: string,
    withDivider: boolean,
  ): void {
    resetConversation();
    if (withDivider) {
      transcript = addDivider(transcript, crypto.randomUUID(), dividerText(provider, model));
      persistRecord();
    }
  }

  function replaceRecord(record: AssistantRecord | null): void {
    if (disposed) return;
    stop();
    recordVersion += 1;
    activeReplyId = null;
    resetConversation();
    candidates = undefined;
    findDataView = undefined;
    findDataWaitingForOwner = false;
    findDataRun = undefined;
    findingEpoch += 1;
    const replacement = readInitialRecord(record);
    sendRows = replacement.sendRows;
    transcript = replacement.transcript;
    notify();
  }

  function clearConversation(): void {
    resetConversation();
    sentContexts.clear();
    transcript = emptyTranscript();
    recordVersion += 1;
  }

  function newConversation(): void {
    if (disposed || running || deps.commands.getState().access === 'viewer') return;
    clearConversation();
    persistRecord();
    notify();
  }

  function editorChanged(): void {
    if (disposed) return;
    const requested = deps.commands.getState().findDataRequest;
    if (openingRequest && requested === null) {
      openingRequest = null;
      stop();
      findingEpoch += 1;
      findDataView = undefined;
      findDataWaitingForOwner = false;
      findDataRun = undefined;
    }
    if (requested && requested !== openingRequest) {
      if (running) stop();
      else findData(requested);
    }
    checkInterruption?.();
    if (findDataWaitingForOwner && deps.commands.getState().access !== 'viewer') resumeFindData();
    if (!running) followEarlyEndingStep(deps.commands.getState());
    notify();
  }

  /**
   * Keeps the early-ending note in step with the editor's own Undo and Redo: undoing the
   * reply's step marks its changes undone and retires the chat's Undo; redoing it marks them
   * kept again. Any other history leaves the note as it last was.
   */
  function followEarlyEndingStep(state: EditorState): void {
    const step = earlyEnding?.step;
    if (!step) return;
    if (isUndoTargetUndone(step, state)) {
      if (undoTarget?.replyId === step.replyId) undoTarget = null;
      setEarlyEndingOutcome(step.replyId, 'undone');
    } else if (isUndoTargetCurrent(step, state)) {
      setEarlyEndingOutcome(step.replyId, 'kept');
    }
  }

  function effectiveRows(): boolean {
    return sendRows && organization?.rows !== false;
  }

  async function refreshUsage(): Promise<void> {
    if (!deps.organization || connection.state !== 'connected' || !connection.organization) return;
    const epoch = connectEpoch;
    const signal = connectAbort?.signal;
    if (!signal || signal.aborted) return;
    try {
      const usage = await readUsage(deps.organization.transport, signal);
      if (disposed || epoch !== connectEpoch || !usage || !organization) return;
      organization = { ...organization, usage };
      notify();
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  /** Restores workspace policy without replacing a live workspace connection on a failed read.
   * @throws {DOMException} When the connection attempt is aborted.
   */
  async function restoreOrganization(
    epoch: number,
    signal: AbortSignal,
    force = false,
  ): Promise<boolean> {
    const target = deps.organization;
    if (!target) return false;
    const result = await readOrganization(target.transport, signal);
    if (disposed || epoch !== connectEpoch) return true;
    if (result.kind === 'failed') {
      if (force) {
        connectError = result.message;
        notify();
        return true;
      }
      if (connection.state === 'connected' && connection.organization && organization) {
        organization = { ...organization, error: result.message };
        return true;
      }
      organization = {
        host: target.host,
        status: 'unavailable',
        notice: result.message,
        ownKeys: true,
        rows: true,
      };
      return false;
    }
    const config = result.config;
    organizationConfig = config;
    organization = organizationPolicy(target.host, config, organization?.usage);
    if (organization.status !== 'on') {
      if (!config.ownKeys || (connection.state === 'connected' && connection.organization)) {
        connection = NONE_CONNECTION;
        activeClient = null;
      }
      return !config.ownKeys;
    }
    if (!force && config.ownKeys && ownKeyHosts.has(target.host)) return false;
    connectOrganization(config, target);
    await refreshUsage();
    return true;
  }

  function connectOrganization(
    config: OrganizationAssistant,
    target: NonNullable<SessionDeps['organization']>,
  ): void {
    const models = organizationModels(config);
    const listed = (id: string | undefined) =>
      id !== undefined && models.some((entry) => entry.id === id);
    const tab = organizationChoices.get(target.host);
    const stored = readOrganizationModel(target.host);
    const model = listed(tab)
      ? (tab ?? '')
      : listed(stored)
        ? (stored ?? '')
        : (config.defaultModel?.id ?? '');
    const provider = modelProvider(config, model) ?? config.models[0].provider;
    if (
      conversationModel &&
      (conversationModel.provider !== provider || conversationModel.model !== model)
    )
      resetConversationForSwitch(provider, model, transcript.entries.length > 0);
    activeClient = createProxyClient(provider, target.transport);
    connection = {
      state: 'connected',
      organization: true,
      key: { provider, label: '', remembered: false },
      models,
      model,
    };
    conversationModel = { provider, model };
    connectError = undefined;
    notify();
  }

  async function useOrganization(): Promise<void> {
    if (disposed || !deps.organization) return;
    ownKeyHosts.delete(deps.organization.host);
    stop();
    const { epoch, signal } = nextConnectAttempt();
    restoring = true;
    notify();
    try {
      await restoreOrganization(epoch, signal, true);
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (epoch === connectEpoch) {
        restoring = false;
        notify();
        resumeFindData();
      }
    }
  }

  async function restore(): Promise<void> {
    restoring = true;
    notify();
    const { epoch, signal } = nextConnectAttempt();
    try {
      if (deps.organization) {
        const connected = await restoreOrganization(epoch, signal);
        if (epoch !== connectEpoch || connected) return;
      }
      const kept = await firstKeptKey();
      if (epoch !== connectEpoch) return;
      if (!kept) {
        await announceVaultSessionState();
        return;
      }
      const baseUrl = kept.provider === 'custom' ? kept.baseUrl : undefined;
      connection = { state: 'checking', provider: kept.provider };
      connectError = undefined;
      notify();
      try {
        const client = await createModelClient(kept.provider, {
          key: kept.key,
          ...(baseUrl ? { baseUrl } : {}),
        });
        if (epoch !== connectEpoch) return;
        const { models, model } = await resolveRestoreModels(client, kept, signal);
        if (epoch !== connectEpoch) return;
        const keyLine: KeyLine = {
          provider: kept.provider,
          label: kept.label,
          remembered: kept.remembered,
          ...(baseUrl === undefined ? {} : { baseUrl }),
        };
        activeClient = client;
        connection = { state: 'connected', key: keyLine, models, model };
        connectError = undefined;
        lastChoice = { provider: kept.provider, model };
        conversationModel = { provider: kept.provider, model };
        await announceVaultSessionState();
        notify();
      } catch (error) {
        if (epoch !== connectEpoch || signal.aborted) return;
        failConnection(error, kept.provider, baseUrl);
        notify();
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (epoch === connectEpoch) {
        restoring = false;
        notify();
        resumeFindData();
      }
    }
  }

  async function connect(input: ConnectInput): Promise<void> {
    if (disposed || organization?.ownKeys === false) return;
    restoring = false;
    stop();
    const { epoch, signal } = nextConnectAttempt();
    const previous = connection;
    const previousClient = activeClient;
    const key = (input.key ?? '').trim();
    const baseUrl = input.provider === 'custom' ? input.baseUrl?.trim() || undefined : undefined;
    connection = { state: 'checking', provider: input.provider };
    connectError = undefined;
    notify();
    try {
      if (input.provider !== 'custom' && !key) {
        throw new KeyStorageError('Enter an API key before connecting.');
      }
      const client = await createModelClient(input.provider, {
        key,
        ...(baseUrl ? { baseUrl } : {}),
      });
      if (epoch !== connectEpoch) return;
      await client.checkKey(signal);
      if (epoch !== connectEpoch) return;
      const listed = await client.listModels(signal);
      if (epoch !== connectEpoch) return;
      const { models, model } = mergeModels(
        input.provider,
        listed,
        input.model?.trim() || undefined,
      );
      const keyLine = await keepKey(input.provider, key, {
        remember: input.remember,
        ...(baseUrl ? { baseUrl } : {}),
        hostname: deps.hostname,
      });
      if (epoch !== connectEpoch) return;
      if (
        conversationModel !== null &&
        (conversationModel.provider !== input.provider || conversationModel.model !== model)
      ) {
        resetConversationForSwitch(
          input.provider,
          model,
          Boolean(model) && transcript.entries.length > 0,
        );
      }
      if (deps.organization) ownKeyHosts.add(deps.organization.host);
      activeClient = client;
      connection = { state: 'connected', key: keyLine, models, model };
      connectError = undefined;
      lastChoice = { provider: input.provider, model };
      if (input.provider === 'custom' && model) writeModelChoice(input.provider, model);
      conversationModel = { provider: input.provider, model };
      await announceVaultSessionState();
      notify();
      resumeFindData();
    } catch (error) {
      if (epoch !== connectEpoch || signal.aborted) return;
      failConnection(error, input.provider, baseUrl);
      if (previous.state === 'connected') {
        connection = previous;
        activeClient = previousClient;
      }
      notify();
    }
  }

  function clearConnectError(): void {
    if (disposed || connectError === undefined) return;
    connectError = undefined;
    notify();
  }

  async function forget(): Promise<void> {
    if (connection.state === 'connected' && connection.organization) return;
    if (deps.organization) ownKeyHosts.delete(deps.organization.host);
    restoring = false;
    stop();
    const provider =
      connection.state === 'connected'
        ? connection.key.provider
        : connection.state === 'checking'
          ? connection.provider
          : lastChoice?.provider;
    const remembered = connection.state === 'connected' && connection.key.remembered;
    connectEpoch += 1;
    connectAbort?.abort();
    connectAbort = null;
    activeClient = null;
    resetConversation();
    connectError = undefined;
    connection = NONE_CONNECTION;
    if (findDataView && findDataView.needs !== 'opendata') updateFindData({ needs: 'model' });
    lastChoice = null;
    conversationModel = null;
    try {
      if (provider) await forgetKey(provider);
    } catch (error) {
      if (error instanceof KeyStorageError) {
        if (remembered) connectError = error.message;
      } else {
        console.error('Assistant forget failed unexpectedly.', {
          provider,
          errorClass: error instanceof Error ? error.name : typeof error,
        });
        connectError = 'Could not forget this key. Try again.';
      }
    }
    await announceVaultSessionState();
    if (organization?.status === 'on') await useOrganization();
    notify();
  }

  /** Chooses a model while keeping workspace and own-key preferences separate. */
  function chooseModel(id: string): void {
    if (disposed || connection.state !== 'connected') return;
    const trimmed = id.trim();
    if (
      !trimmed ||
      trimmed === connection.model ||
      (connection.organization && !connection.models.some((model) => model.id === trimmed))
    )
      return;
    stop();
    const models = connection.models.some((entry) => entry.id === trimmed)
      ? connection.models
      : [...connection.models, { id: trimmed, label: trimmed, tested: false }];
    connection = { ...connection, models, model: trimmed };
    conversationModel = { provider: connection.key.provider, model: trimmed };
    if (connection.organization && deps.organization && organizationConfig) {
      const provider = modelProvider(organizationConfig, trimmed);
      if (!provider) return;
      organizationChoices.set(deps.organization.host, trimmed);
      writeOrganizationModel(deps.organization.host, trimmed);
      activeClient = createProxyClient(provider, deps.organization.transport);
      connection = { ...connection, key: { provider, label: '', remembered: false } };
      conversationModel = { provider, model: trimmed };
    } else {
      lastChoice = { provider: connection.key.provider, model: trimmed };
      writeModelChoice(connection.key.provider, trimmed);
    }
    resetConversationForSwitch(connection.key.provider, trimmed, transcript.entries.length > 0);
    notify();
  }

  function setSendRows(on: boolean): void {
    if (disposed || organization?.rows === false || sendRows === on) return;
    sendRows = on;
    persistRecord();
    notify();
  }

  function handleReplyEvent(replyId: string, replyConversation: number, event: ReplyEvent): void {
    if (disposed) return;
    if (event.type === 'text') {
      transcript = appendReplyText(transcript, replyId, event.delta);
      notify();
    } else if (event.type === 'change') {
      transcript = addReplyChange(transcript, replyId, event.change);
      notify();
    } else if (event.type === 'suggestions') {
      suggestions = { replyId, field: event.field, options: event.options };
      notify();
    } else if (
      event.type === 'usage' &&
      event.costUsd !== undefined &&
      conversation === replyConversation
    ) {
      costUsd = (costUsd ?? 0) + event.costUsd;
      notify();
    }
  }

  async function discardRejectedKey(provider: ProviderId): Promise<void> {
    activeClient = null;
    connection = NONE_CONNECTION;
    if (lastChoice?.provider === provider) lastChoice = null;
    try {
      await forgetKey(provider);
    } catch (error) {
      // The live key is cleared even when persisted storage is unavailable.
      if (!(error instanceof KeyStorageError)) throw error;
    }
    await announceVaultSessionState();
  }

  /**
   * A reply that ended early keeps the changes it made, so the next request's history
   * records the request and what happened to it; otherwise the model would not know.
   */
  function recordEarlyEnding(
    replyId: string,
    exchange: ReplyExchange,
    replyConversation: number,
    reason: string,
    changes: readonly ReplyChange[],
  ): void {
    if (conversation !== replyConversation) return;
    const message = exchange.client.assistantMessage(earlyEndingNote(reason, changes, 'kept'));
    earlyEnding = {
      replyId,
      message,
      client: exchange.client,
      reason,
      changes,
      outcome: 'kept',
      step: undoTarget?.replyId === replyId ? undoTarget : null,
    };
    nativeMessages = [...nativeMessages, exchange.client.userMessage(exchange.request), message];
  }

  /**
   * Rewrites a reply's early-ending note for what happened to its changes, so the model never
   * treats undone changes as kept or redone ones as undone.
   */
  function setEarlyEndingOutcome(replyId: string, outcome: EarlyChangesOutcome): void {
    const record = earlyEnding;
    if (record?.replyId !== replyId || record.outcome === outcome) return;
    const message = record.client.assistantMessage(
      earlyEndingNote(record.reason, record.changes, outcome),
    );
    nativeMessages = nativeMessages.map((entry) => (entry === record.message ? message : entry));
    earlyEnding = { ...record, message, outcome };
  }

  async function settleReply(
    reply: AssistantReply,
    exchange: ReplyExchange,
    beforeReplyProject: StudioProject,
    result: ReplyResult,
    replyConversation: number,
  ): Promise<void> {
    const { ending } = result;
    const provider = exchange.client.provider;
    // Every ending keeps the changes that applied, as one step the reply's Undo reverts.
    undoTarget = undoTargetForReply(deps.commands.getState(), reply, beforeReplyProject);
    if (conversation === replyConversation) nativeMessages = result.messages;
    // A finished reply's history carries no note of its own, so no older note follows the editor.
    if (ending.kind === 'done' && conversation === replyConversation) earlyEnding = null;
    if (ending.kind !== 'done')
      recordEarlyEnding(
        reply.id,
        exchange,
        replyConversation,
        endingReason(ending),
        result.changes,
      );
    transcript = endReply(
      transcript,
      reply.id,
      ending.kind,
      endingCopy(ending, provider),
      endingDetail(ending),
    );
    if (ending.kind === 'providerError' && ending.error.kind === 'auth') {
      await discardRejectedKey(provider);
    }
  }

  function failReplyUnexpectedly(
    reply: AssistantReply,
    exchange: ReplyExchange,
    beforeReplyProject: StudioProject,
    model: string,
    cause: unknown,
    replyConversation: number,
  ): void {
    undoTarget = undoTargetForReply(deps.commands.getState(), reply, beforeReplyProject);
    console.error('Assistant reply failed unexpectedly.', {
      provider: exchange.client.provider,
      model,
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
    const changes =
      transcript.entries.find(
        (entry): entry is Extract<TranscriptEntry, { role: 'assistant' }> =>
          entry.role === 'assistant' && entry.id === reply.id,
      )?.changes ?? [];
    recordEarlyEnding(
      reply.id,
      exchange,
      replyConversation,
      'it stopped on an unexpected error',
      changes,
    );
    transcript = endReply(transcript, reply.id, 'failed', UNEXPECTED_STOP_COPY, {
      retryable: true,
    });
  }

  function send(request: string, context?: SendContext): void {
    const trimmed = request.trim();
    if (
      disposed ||
      !trimmed ||
      running ||
      connection.state !== 'connected' ||
      !connection.model ||
      !activeClient
    )
      return;
    const startState = deps.commands.getState();
    if (startState.access === 'viewer') return;

    const client = activeClient;
    const model = connection.model;
    const replyId = crypto.randomUUID();
    const reply: AssistantReply = { id: replyId, recorded: false };
    sentContexts.set(replyId, context);
    const beforeReplyProject = startState.history.present;
    let lastProducedProject = beforeReplyProject;
    const { text: userMessageText } = buildTurnMessage(
      beforeReplyProject,
      effectiveRows(),
      trimmed,
      context,
    );
    const exchange: ReplyExchange = { client, request: userMessageText };
    const controller = new AbortController();
    const replyConversation = conversation;
    const replyRecordVersion = recordVersion;
    const interrupted = (): boolean => {
      const current = deps.commands.getState();
      // A finished boundary load swaps in an attached copy of the same document: no interruption.
      if (isAttachedCopy(lastProducedProject, current.history.present))
        lastProducedProject = current.history.present;
      if (current.access === 'viewer' || current.history.present !== lastProducedProject)
        controller.abort();
      return controller.signal.aborted;
    };
    checkInterruption = interrupted;
    activeAbort = controller;
    activeReplyId = replyId;
    running = true;
    progress = 'Thinking';
    suggestions = undefined;
    transcript = startReply(
      addRequest(transcript, crypto.randomUUID(), trimmed, context?.selected),
      replyId,
    );
    persistRecord();
    notify();

    void runReply({
      client,
      model,
      system: SYSTEM_PROMPT,
      messages: nativeMessages,
      request: userMessageText,
      tools: editorAssistantTools(),
      project() {
        interrupted();
        return deps.commands.getState().history.present;
      },
      async apply(call) {
        if (interrupted()) return { ok: false, message: 'Stopped.' };
        const unloaded = await loadBoundariesForAssistant(deps.commands, call);
        if (unloaded) return unloaded;
        if (interrupted()) return { ok: false, message: 'Stopped.' };
        // Apply and record in one synchronous step: anything that checks for an interruption
        // while the edit renders must already see this reply's project as its own.
        const outcome = applyAssistantCall(deps.commands, call, reply);
        lastProducedProject = deps.commands.getState().history.present;
        return outcome;
      },
      sendRows: effectiveRows(),
      signal: controller.signal,
      onEvent(event) {
        if (!interrupted()) handleReplyEvent(replyId, replyConversation, event);
      },
      onToolSettled(name, ok) {
        if (disposed) return;
        progress = progressAfterTool(name, ok);
        notify();
      },
    })
      .then(
        (result) => {
          if (!disposed && recordVersion === replyRecordVersion) {
            return settleReply(reply, exchange, beforeReplyProject, result, replyConversation);
          }
        },
        (cause) => {
          if (!disposed && recordVersion === replyRecordVersion) {
            failReplyUnexpectedly(
              reply,
              exchange,
              beforeReplyProject,
              model,
              cause,
              replyConversation,
            );
          }
        },
      )
      .finally(() => {
        deps.commands.dispatch({ type: 'editGroupClosed', group: assistantGroup(replyId) });
        checkInterruption = null;
        activeAbort = null;
        activeReplyId = null;
        running = false;
        void refreshUsage();
        startRequestedFindData();
        // Key deletion may have yielded to disposal or an external record replacement.
        if (disposed || recordVersion !== replyRecordVersion) {
          if (!disposed) notify();
          return;
        }
        persistRecord();
        notify();
      });
  }

  function undo(replyId: string): boolean {
    const state = deps.commands.getState();
    if (
      disposed ||
      running ||
      !isUndoTargetCurrent(undoTarget, state) ||
      undoTarget.replyId !== replyId
    ) {
      if (undoTarget !== null && !isUndoTargetCurrent(undoTarget, state)) {
        undoTarget = null;
        notify();
      }
      return false;
    }
    deps.commands.dispatch({ type: 'undone' });
    undoTarget = null;
    setEarlyEndingOutcome(replyId, 'undone');
    notify();
    return true;
  }

  function retry(replyId: string, options: { undo?: boolean } = {}): void {
    // Checked before the undo below, so a retry that could not send never reverts the reply.
    if (
      disposed ||
      running ||
      connection.state !== 'connected' ||
      !connection.model ||
      !activeClient ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    const index = transcript.entries.findIndex((entry) => entry.id === replyId);
    const request = transcript.entries[index - 1];
    if (index < 1 || request?.role !== 'you') return;
    if (options.undo && !undo(replyId)) return;
    const context = sentContexts.has(replyId)
      ? sentContexts.get(replyId)
      : request.context === undefined
        ? undefined
        : { selected: request.context };
    send(request.text, context);
  }

  function applySuggestion(option: string): void {
    if (
      disposed ||
      connection.state !== 'connected' ||
      !connection.model ||
      !suggestions ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    if (applyWithNotice(deps.commands, suggestionOperation(suggestions.field, option))) {
      suggestions = undefined;
      notify();
    }
  }

  function preview(request: string, context?: SendContext): SentPreview {
    return buildSentPreview({
      project: deps.commands.getState().history.present,
      sendRows: effectiveRows(),
      connection,
      nativeMessages,
      request,
      context,
    });
  }

  /** Replaces the given candidates fields and drops any earlier error unless `next` sets one. */
  function updateCandidates(next: Partial<NonNullable<AssistantView['candidates']>>): void {
    if (!candidates) return;
    const {
      error: _error,
      body: _body,
      detail: _detail,
      tone: _tone,
      retry: _retry,
      ...rest
    } = candidates;
    candidates = { ...rest, ...next };
    notify();
  }

  async function settleSuggestion(
    result: ReplyResult | { unexpected: unknown },
    builder: CandidateBuilder,
    provider: ProviderId,
    model: string,
    current: () => boolean,
  ): Promise<void> {
    if ('unexpected' in result) {
      console.error('Assistant suggestion failed unexpectedly.', {
        provider,
        model,
        errorClass:
          result.unexpected instanceof Error ? result.unexpected.name : typeof result.unexpected,
      });
      updateCandidates({
        running: false,
        building: undefined,
        error: CANDIDATES_FAILED_COPY,
        body: CANDIDATES_UNCHANGED_COPY,
        tone: 'danger',
        retry: 'tryAgain',
      });
      return;
    }
    const { ending } = result;
    // Only a reply that ends done finishes the open candidate; otherwise it may be half built.
    if (ending.kind === 'done') builder.finish();
    if (ending.kind === 'providerError' && ending.error.kind === 'auth') {
      await discardRejectedKey(provider);
      if (!current()) return;
    }
    const error = candidatesEndingCopy(ending, provider);
    updateCandidates({
      running: false,
      building: undefined,
      ...(error === undefined ? {} : { error }),
      ...(ending.kind === 'failed'
        ? {
            body: CANDIDATES_UNCHANGED_COPY,
            detail: ending.message,
            tone: 'danger',
            retry: 'tryAgain',
          }
        : ending.kind === 'limit'
          ? { tone: 'warning' }
          : {}),
    });
  }

  function suggestCharts(request: string, withRows = effectiveRows()): void {
    const trimmed = request.trim();
    if (
      disposed ||
      !trimmed ||
      running ||
      connection.state !== 'connected' ||
      !connection.model ||
      !activeClient
    )
      return;
    const startState = deps.commands.getState();
    if (startState.access === 'viewer') return;

    const client = activeClient;
    const provider = connection.key.provider;
    const model = connection.model;
    const requestProject = startState.history.present;
    const controller = new AbortController();
    const runConversation = conversation;
    const runRecordVersion = recordVersion;
    const current = () =>
      !disposed && recordVersion === runRecordVersion && activeAbort === controller;
    const builder = createCandidateBuilder(
      requestProject,
      () => {
        if (current()) updateCandidates({ items: builder.finished() });
      },
      controller.signal,
    );
    // Candidates never touch history, so only a lost chart lock interrupts them.
    checkInterruption = () => {
      if (deps.commands.getState().access === 'viewer') controller.abort();
      return controller.signal.aborted;
    };
    activeAbort = controller;
    running = true;
    candidates = { request: trimmed, items: [], running: true };
    notify();

    void runReply({
      mode: 'candidates',
      client,
      model,
      system: SYSTEM_PROMPT,
      messages: [],
      request: buildTurnMessage(requestProject, withRows && organization?.rows !== false, trimmed)
        .text,
      tools: editorAssistantTools(),
      project: builder.project,
      apply: builder.apply,
      sendRows: withRows && organization?.rows !== false,
      signal: controller.signal,
      onEvent(event) {
        if (!current() || controller.signal.aborted) return;
        if (event.type === 'candidate') {
          builder.open(event.title, event.caption);
          updateCandidates({ building: event.title });
        } else if (event.type === 'usage' && event.costUsd !== undefined) {
          if (conversation !== runConversation || !current()) return;
          costUsd = (costUsd ?? 0) + event.costUsd;
          notify();
        }
      },
    })
      .then(
        (result) => {
          if (current()) return settleSuggestion(result, builder, provider, model, current);
        },
        (cause) => {
          if (current())
            return settleSuggestion({ unexpected: cause }, builder, provider, model, current);
        },
      )
      .finally(() => {
        if (activeAbort !== controller) return;
        checkInterruption = null;
        activeAbort = null;
        running = false;
        void refreshUsage();
        startRequestedFindData();
        if (!disposed) notify();
      });
  }

  function pickCandidate(index: number): boolean {
    const picked = candidates?.items[index];
    // A chat reply may be editing the chart; only a suggestion run gives way to a pick.
    if (disposed || !candidates || !picked || (running && !candidates.running)) return false;
    if (candidates.running) {
      stop();
      activeAbort = null;
      checkInterruption = null;
      running = false;
      candidates = { ...candidates, running: false, building: undefined };
      // The cancelled run's own settle returns early once it is no longer active, so the
      // usage it spent is refreshed here.
      void refreshUsage();
    }
    let refusal: string | undefined;
    const ok = runOperations(
      deps.commands,
      picked.calls,
      (message) => {
        refusal = message;
      },
      pickedCandidateLabel(picked.title),
    );
    // A picked candidate is used up: picking again would stack its calls on themselves.
    if (ok) {
      candidates = undefined;
      notify();
    } else
      updateCandidates({
        error: CANDIDATE_REFUSED_COPY,
        body: refusal,
        tone: 'warning',
        retry: 'suggestAgain',
      });
    return ok;
  }

  function clearCandidates(): void {
    if (disposed || !candidates || candidates.running) return;
    candidates = undefined;
    notify();
  }

  function updateFindData(next: Partial<FindDataView>): void {
    if (!findDataView) return;
    findDataView = { ...findDataView, ...next };
    notify();
  }

  function startRequestedFindData(): void {
    if (disposed || running) return;
    const requested = deps.commands.getState().findDataRequest;
    if (requested && requested !== openingRequest) findData(requested);
  }

  function findData(request: FindDataRequest): void {
    if (disposed || running) return;
    if (deps.commands.getState().findDataRequest !== request)
      deps.commands.dispatch({ type: 'findDataRequested', request });
    if (deps.commands.getState().findDataRequest !== request) return;
    findDataWaitingForOwner = false;
    openingRequest = request;
    findDataRun = undefined;
    findDataView = { request, steps: [], running: false };
    notify();
    void runFindData();
  }

  function resumeFindData(): void {
    if (
      findDataView &&
      (findDataView.needs || findDataWaitingForOwner) &&
      !findDataView.running &&
      !running
    )
      void runFindData();
  }

  function sendFindData(question: string): void {
    if (
      disposed ||
      running ||
      findDataView?.needs !== 'send' ||
      !question.trim() ||
      connection.state !== 'connected' ||
      !connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    findDataRun = undefined;
    findDataView = {
      request: { ...findDataView.request, question: question.trim() },
      steps: [],
      running: false,
      needs: 'send',
    };
    void runFindData(undefined, true);
  }

  function retryFindData(): void {
    if (
      disposed ||
      running ||
      !findDataView ||
      connection.state !== 'connected' ||
      !connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    findDataRun = undefined;
    void runFindData(undefined, true);
  }

  async function runFindData(revision?: string, pressed = false): Promise<void> {
    if (disposed || running || !findDataView) return;
    const pending = findDataView;
    if (pressed) findDataWaitingForOwner = false;
    updateFindData({ completed: undefined, ...(pressed ? { needs: undefined } : {}) });
    const epoch = ++findingEpoch;
    const current = () => !disposed && findingEpoch === epoch;
    try {
      const kept = await getOpenDataKey();
      if (!current() || running) return;
      if (!kept) {
        updateFindData({ needs: 'opendata', running: false });
        return;
      }
      if (connection.state !== 'connected' || !activeClient) {
        updateFindData({ needs: 'model', error: undefined, running: false });
        return;
      }
      if (!pressed || !connection.model || deps.commands.getState().access === 'viewer') {
        findDataWaitingForOwner = deps.commands.getState().access === 'viewer';
        updateFindData({
          needs: findDataRun || pending.proposal ? undefined : 'send',
          error: undefined,
          running: false,
        });
        return;
      }
      findDataWaitingForOwner = false;
      const client = activeClient;
      const provider = connection.key.provider;
      const model = connection.model;
      const controller = new AbortController();
      const live = () => current() && !controller.signal.aborted;
      activeAbort = controller;
      checkInterruption = () => {
        if (deps.commands.getState().access === 'viewer') {
          findDataWaitingForOwner = true;
          controller.abort();
        }
        return controller.signal.aborted;
      };
      if (!findDataRun) {
        updateFindData({ steps: [] });
        findDataRun = createFindDataRun(pending.request);
      }
      running = true;
      findDataView = {
        request: pending.request,
        steps: findDataView?.steps ?? [],
        ...(pending.proposal && { proposal: pending.proposal }),
        running: true,
      };
      notify();
      let proposedThisRun = false;
      try {
        const result = await findDataRun.reply(
          {
            client,
            model,
            project: () => deps.commands.getState().history.present,
            signal: controller.signal,
            key: kept.key,
            onStep(step) {
              if (live()) updateFindData({ steps: [...(findDataView?.steps ?? []), step] });
            },
            onProposal(proposal) {
              if (live()) {
                proposedThisRun = true;
                updateFindData({ proposal });
                if (findDataView?.reply !== undefined) updateFindData({ reply: undefined });
              }
            },
            onText(delta) {
              if (live() && !proposedThisRun)
                updateFindData({ reply: (findDataView?.reply ?? '') + delta });
            },
          },
          revision,
        );
        if (!current()) return;
        const { ending } = result;
        if (ending.kind === 'done' && !findDataView?.proposal) updateFindData({ completed: true });
        if (ending.kind === 'hostEnded' && ending.cause instanceof OpenDataError) {
          if (ending.cause.kind === 'auth') {
            try {
              await forgetOpenDataKey();
            } catch (error) {
              if (!(error instanceof KeyStorageError)) throw error;
              console.error('Could not remove the rejected OpenData key.', {
                tool: ending.tool,
                errorClass: error.name,
              });
            }
          }
          if (!current()) return;
          updateFindData({
            needs: 'opendata',
            error: ending.cause.kind === 'auth' ? OPENDATA_EXPIRED_COPY : ending.cause.message,
          });
          findDataRun = undefined;
        } else if (live() || ending.kind === 'stopped') {
          if (ending.kind === 'providerError' && ending.error.kind === 'auth') {
            await discardRejectedKey(provider);
            if (!current()) return;
            updateFindData({ needs: 'model' });
          }
          const error = findDataEndingCopy(ending, provider);
          if (error !== undefined)
            updateFindData({
              error,
              ...(ending.kind === 'failed' ? { detail: endingDetail(ending).detail } : {}),
            });
        }
      } finally {
        if (activeAbort === controller) {
          activeAbort = null;
          checkInterruption = null;
          running = false;
        }
        if (current()) updateFindData({ running: false });
        else notify();
        void refreshUsage();
        startRequestedFindData();
        if (current() && findDataWaitingForOwner && deps.commands.getState().access !== 'viewer')
          resumeFindData();
      }
    } catch (error) {
      if (!current()) return;
      if (!(error instanceof KeyStorageError))
        console.error('Finding OpenData failed unexpectedly.', {
          provider: connection.state === 'connected' ? connection.key.provider : undefined,
          errorClass: error instanceof Error ? error.name : typeof error,
        });
      updateFindData({
        running: false,
        error: error instanceof KeyStorageError ? error.message : UNEXPECTED_REPLY_COPY,
      });
    }
  }

  async function connectOpenData(key: string, remember: boolean): Promise<void> {
    if (disposed) return;
    try {
      await keepOpenDataKey(key, { remember, hostname: deps.hostname });
      if (disposed) return;
      updateFindData({ error: undefined });
      resumeFindData();
    } catch (error) {
      if (!(error instanceof KeyStorageError))
        console.error('OpenData connect failed unexpectedly.', {
          provider: 'opendata',
          errorClass: error instanceof Error ? error.name : typeof error,
        });
      updateFindData({
        error: error instanceof KeyStorageError ? error.message : UNEXPECTED_REPLY_COPY,
      });
    }
  }

  function reviseProposal(text: string): void {
    const trimmed = text.trim();
    if (
      !trimmed ||
      !findDataView ||
      !findDataRun ||
      running ||
      disposed ||
      connection.state !== 'connected' ||
      !connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    void runFindData(trimmed, true);
  }

  async function useProposal(): Promise<boolean> {
    const pending = findDataView;
    if (disposed || running || !pending?.proposal) return false;
    const result = applyOperationResult(
      deps.commands,
      openDataImportCall(pending.proposal, {
        pageUrl: datasetPageUrl(pending.proposal.proposal.dataset),
        retrievedAt: new Date().toISOString(),
      }),
    );
    if (!result.ok) {
      updateFindData({ error: result.message });
      return false;
    }
    findDataView = undefined;
    findDataWaitingForOwner = false;
    findDataRun = undefined;
    openingRequest = null;
    findingEpoch += 1;
    clearConversation();
    deps.commands.dispatch({ type: 'imported' });
    deps.commands.navigate({ name: 'data' });
    sendRows = false;
    persistRecord();
    deps.commands.dispatch({
      type: 'assistantRequested',
      text: '',
      checks: [],
    });
    notify();
    return true;
  }

  const session: AssistantSession = {
    findData,
    sendFindData,
    retryFindData,
    useProposal,
    reviseProposal,
    connectOpenData,
    view,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore,
    useOrganization,
    connect,
    clearConnectError,
    forget,
    chooseModel,
    setSendRows,
    send,
    stop,
    editorChanged,
    replaceRecord,
    undo,
    retry,
    applySuggestion,
    preview,
    suggestCharts,
    pickCandidate,
    clearCandidates,
    newConversation,
    dispose,
  };

  return session;
}
