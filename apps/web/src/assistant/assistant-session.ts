/** The assistant session for one open chart: connection, replies against the editor, and the stored record. */

import {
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
import type { SuggestInput } from '@openstudio/core/assistant/suggest';
import { assistantTools } from '@openstudio/core/assistant/tools';
import {
  addDivider,
  addReplyChange,
  addRequest,
  appendReplyText,
  emptyTranscript,
  endReply,
  startReply,
  type Transcript,
} from '@openstudio/core/assistant/transcript';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import { type AssistantRecord, parseAssistantRecord } from '@openstudio/library/assistant-record';
import type { CommandDeps } from '../editor/commands/commands';
import {
  type AssistantReply,
  applyAssistantCall,
  applyWithNotice,
  undoAssistantReply,
} from '../editor/commands/run-operation';
import type { EditorState } from '../editor/state/state';
import { connectCopy, endingCopy, UNEXPECTED_REPLY_COPY } from './assistant-copy';
import { buildSentPreview, buildTurnMessage } from './assistant-preview';
import { announceKeyChange } from './key-present';
import {
  forgetKey,
  getKey,
  type KeptKey,
  type KeyLine,
  KeyStorageError,
  keepKey,
  keyLines,
} from './keys/vault';

/** Whether the panel can send, and with which key and model. */
export type Connection =
  | { state: 'none' }
  | { state: 'checking'; provider: ProviderId }
  | { state: 'connected'; key: KeyLine; models: ModelInfo[]; model: string };

/** The next request as "See what is sent" shows it, with the key removed. */
export interface SentPreview {
  parts: { label: string; text: string }[];
  body: string;
}

/** Everything the panel renders. */
export interface AssistantView {
  connection: Connection;
  connectError?: string;
  transcript: Transcript;
  running: boolean;
  sendRows: boolean;
  undoReplyId?: string;
  suggestions?: { replyId: string; field: SuggestInput['field']; options: string[] };
  costUsd?: number;
  readOnly: boolean;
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
  view(): AssistantView;
  subscribe(listener: () => void): () => void;
  restore(): Promise<void>;
  connect(input: ConnectInput): Promise<void>;
  forget(): Promise<void>;
  chooseModel(id: string): void;
  setSendRows(on: boolean): void;
  send(request: string, context?: SendContext): void;
  stop(): void;
  undo(replyId: string): boolean;
  applySuggestion(option: string): void;
  preview(request: string, context?: SendContext): SentPreview;
  dispose(): void;
}

/** What a session needs from the editor. */
export interface SessionDeps {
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

interface ActiveMonitor {
  check(): boolean;
  stop(): void;
}

const MONITOR_INTERVAL_MS = 25;
const ASSISTANT_GROUP_PREFIX = 'assistant:';
const NONE_CONNECTION: Connection = { state: 'none' };

// Remembers the tab's last connected provider and model across chart switches in memory only.
let lastChoice: { provider: ProviderId; model?: string } | null = null;
const editorSyncers = new WeakMap<AssistantSession, () => void>();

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

function suggestionOperation(field: SuggestInput['field'], option: string): TypedOperationCall {
  if (field === 'alt') return { name: 'text.setAltText', input: { text: option } };
  const key = field === 'description' ? 'subtitle' : field === 'note' ? 'footer' : 'title';
  return { name: 'text.set', input: { key, text: option } };
}

function mergeModels(
  provider: ProviderId,
  listed: readonly ModelInfo[],
  preferred?: string,
): { models: ModelInfo[]; model: string } {
  const models = [...listed];
  if (preferred && !models.some((entry) => entry.id === preferred)) {
    models.unshift({ id: preferred, label: preferred, tested: false });
  }
  if (!models.length) {
    for (const id of PROVIDERS[provider].testedModels) {
      models.push({ id, label: id, tested: true });
    }
  }
  return { models, model: preferred ?? models[0]?.id ?? '' };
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
    if (fallback.model) return fallback;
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

/**
 * Notifies a session that the editor's committed state changed, aborting a running reply
 * immediately on external edits, chart changes or lock loss and refreshing derived view fields.
 * @throws Never.
 */
export function syncEditorState(session: AssistantSession): void {
  editorSyncers.get(session)?.();
}

/**
 * Creates the framework-free assistant session for one open chart.
 * @throws Never.
 */
export function createAssistantSession(deps: SessionDeps): AssistantSession {
  const initial = readInitialRecord(deps.record);
  let connection: Connection = NONE_CONNECTION;
  let connectError: string | undefined;
  let transcript: Transcript = initial.transcript;
  let sendRows = initial.sendRows;
  let running = false;
  let suggestions: AssistantView['suggestions'];
  let costUsd: number | undefined;
  let activeClient: ModelClient | null = null;
  let nativeMessages: NativeMessage[] = [];
  let undoTarget: UndoTarget | null = null;
  let activeAbort: AbortController | null = null;
  let connectAbort: AbortController | null = null;
  let connectEpoch = 0;
  let activeMonitor: ActiveMonitor | null = null;
  let cachedView: AssistantView | null = null;
  const listeners = new Set<() => void>();

  function view(): AssistantView {
    const editorState = deps.commands.getState();
    const readOnly = editorState.access === 'viewer';
    const undoReplyId =
      !running && isUndoTargetCurrent(undoTarget, editorState) ? undoTarget.replyId : undefined;
    if (
      cachedView !== null &&
      cachedView.connection === connection &&
      cachedView.connectError === connectError &&
      cachedView.transcript === transcript &&
      cachedView.running === running &&
      cachedView.sendRows === sendRows &&
      cachedView.undoReplyId === undoReplyId &&
      cachedView.suggestions === suggestions &&
      cachedView.costUsd === costUsd &&
      cachedView.readOnly === readOnly
    ) {
      return cachedView;
    }
    cachedView = {
      connection,
      ...(connectError === undefined ? {} : { connectError }),
      transcript,
      running,
      sendRows,
      ...(undoReplyId === undefined ? {} : { undoReplyId }),
      ...(suggestions === undefined ? {} : { suggestions }),
      ...(costUsd === undefined ? {} : { costUsd }),
      readOnly,
    };
    return cachedView;
  }

  function notify(): void {
    const previous = cachedView;
    const next = view();
    if (previous === next) return;
    for (const listener of listeners) listener();
  }

  function persistRecord(): void {
    deps.saveRecord({ sendRows, transcript });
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
    activeMonitor?.stop();
    activeMonitor = null;
    activeAbort?.abort();
    activeAbort = null;
    connectEpoch += 1;
    connectAbort?.abort();
    connectAbort = null;
  }

  function failConnection(error: unknown, provider: ProviderId, baseUrl?: string): void {
    activeClient = null;
    connection = NONE_CONNECTION;
    connectError = connectCopy(error, provider, baseUrl);
    notify();
  }

  function resetConversationForSwitch(
    provider: ProviderId,
    model: string,
    withDivider: boolean,
  ): void {
    nativeMessages = [];
    costUsd = undefined;
    suggestions = undefined;
    if (withDivider) {
      transcript = addDivider(transcript, crypto.randomUUID(), dividerText(provider, model));
      persistRecord();
    }
  }

  async function restore(): Promise<void> {
    const { epoch, signal } = nextConnectAttempt();
    const kept = await firstKeptKey();
    if (epoch !== connectEpoch) return;
    if (!kept) {
      await announceVaultSessionState();
      return;
    }
    connection = { state: 'checking', provider: kept.provider };
    connectError = undefined;
    notify();
    try {
      const client = await createModelClient(kept.provider, {
        key: kept.key,
        ...(kept.baseUrl ? { baseUrl: kept.baseUrl } : {}),
      });
      if (epoch !== connectEpoch) return;
      const { models, model } = await resolveRestoreModels(client, kept, signal);
      if (epoch !== connectEpoch) return;
      const keyLine: KeyLine = {
        provider: kept.provider,
        label: kept.label,
        remembered: kept.remembered,
        ...(kept.baseUrl === undefined ? {} : { baseUrl: kept.baseUrl }),
      };
      activeClient = client;
      connection = { state: 'connected', key: keyLine, models, model };
      connectError = undefined;
      lastChoice = { provider: kept.provider, model };
      await announceVaultSessionState();
      notify();
    } catch (error) {
      if (epoch !== connectEpoch || signal.aborted) return;
      failConnection(error, kept.provider, kept.baseUrl);
    }
  }

  async function connect(input: ConnectInput): Promise<void> {
    stop();
    const { epoch, signal } = nextConnectAttempt();
    const previous = connection;
    const key = (input.key ?? '').trim();
    const baseUrl = input.baseUrl?.trim() || undefined;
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
        previous.state === 'connected' &&
        (previous.key.provider !== input.provider || previous.model !== model)
      ) {
        resetConversationForSwitch(input.provider, model, transcript.entries.length > 0);
      }
      activeClient = client;
      connection = { state: 'connected', key: keyLine, models, model };
      connectError = undefined;
      lastChoice = { provider: input.provider, model };
      await announceVaultSessionState();
      notify();
    } catch (error) {
      if (epoch !== connectEpoch || signal.aborted) return;
      failConnection(error, input.provider, baseUrl);
    }
  }

  async function forget(): Promise<void> {
    stop();
    const provider =
      connection.state === 'connected'
        ? connection.key.provider
        : connection.state === 'checking'
          ? connection.provider
          : lastChoice?.provider;
    connectEpoch += 1;
    connectAbort?.abort();
    connectAbort = null;
    if (provider) await forgetKey(provider);
    activeClient = null;
    resetConversationForSwitch('openrouter', '', false);
    connectError = undefined;
    connection = NONE_CONNECTION;
    lastChoice = null;
    await announceVaultSessionState();
    notify();
  }

  function chooseModel(id: string): void {
    if (connection.state !== 'connected') return;
    const trimmed = id.trim();
    if (!trimmed || trimmed === connection.model) return;
    stop();
    const models = connection.models.some((entry) => entry.id === trimmed)
      ? connection.models
      : [...connection.models, { id: trimmed, label: trimmed, tested: false }];
    connection = { ...connection, models, model: trimmed };
    lastChoice = { provider: connection.key.provider, model: trimmed };
    resetConversationForSwitch(connection.key.provider, trimmed, true);
    notify();
  }

  function setSendRows(on: boolean): void {
    if (sendRows === on) return;
    sendRows = on;
    persistRecord();
    notify();
  }

  function handleReplyEvent(replyId: string, event: ReplyEvent): void {
    if (event.type === 'text') {
      transcript = appendReplyText(transcript, replyId, event.delta);
      notify();
    } else if (event.type === 'change') {
      transcript = addReplyChange(transcript, replyId, event.change);
      notify();
    } else if (event.type === 'suggestions') {
      suggestions = { replyId, field: event.field, options: event.options };
      notify();
    } else if (event.type === 'usage' && event.costUsd !== undefined) {
      costUsd = (costUsd ?? 0) + event.costUsd;
      notify();
    }
  }

  function settleReply(
    reply: AssistantReply,
    provider: ProviderId,
    beforeReplyProject: StudioProject,
    result: ReplyResult,
  ): void {
    if (result.ending.kind === 'failed') {
      undoAssistantReply(deps.commands, reply.id);
      undoTarget = null;
      if (suggestions?.replyId === reply.id) suggestions = undefined;
    } else {
      undoTarget = undoTargetForReply(deps.commands.getState(), reply, beforeReplyProject);
    }
    nativeMessages = result.messages;
    transcript = endReply(
      transcript,
      reply.id,
      result.ending.kind,
      endingCopy(result.ending, provider),
    );
    deps.commands.dispatch({ type: 'editGroupClosed', group: assistantGroup(reply.id) });
  }

  function failReplyUnexpectedly(
    replyId: string,
    provider: ProviderId,
    model: string,
    cause: unknown,
  ): void {
    undoAssistantReply(deps.commands, replyId);
    deps.commands.dispatch({ type: 'editGroupClosed', group: assistantGroup(replyId) });
    undoTarget = null;
    if (suggestions?.replyId === replyId) suggestions = undefined;
    console.error('Assistant reply failed unexpectedly.', { provider, model }, cause);
    transcript = endReply(transcript, replyId, 'failed', UNEXPECTED_REPLY_COPY);
  }

  function startInterruptionMonitor(
    controller: AbortController,
    startChartId: string | undefined,
    expectedProject: () => StudioProject,
  ): ActiveMonitor {
    const check = (): boolean => {
      const current = deps.commands.getState();
      const interrupted =
        current.access === 'viewer' ||
        current.history.present !== expectedProject() ||
        (startChartId !== undefined && deps.commands.chart?.id !== startChartId);
      if (interrupted && !controller.signal.aborted) controller.abort();
      return interrupted;
    };
    const interval = setInterval(check, MONITOR_INTERVAL_MS);
    return { check, stop: () => clearInterval(interval) };
  }

  function send(request: string, context?: SendContext): void {
    const trimmed = request.trim();
    if (!trimmed || running || connection.state !== 'connected' || !activeClient) return;
    const startState = deps.commands.getState();
    if (startState.access === 'viewer') return;

    const client = activeClient;
    const provider = connection.key.provider;
    const model = connection.model;
    const replyId = crypto.randomUUID();
    const reply: AssistantReply = { id: replyId, recorded: false };
    const beforeReplyProject = startState.history.present;
    let lastProducedProject = beforeReplyProject;
    const { text: userMessageText } = buildTurnMessage(
      beforeReplyProject,
      sendRows,
      trimmed,
      context,
    );
    const controller = new AbortController();
    const monitor = startInterruptionMonitor(
      controller,
      deps.commands.chart?.id,
      () => lastProducedProject,
    );
    activeMonitor?.stop();
    activeMonitor = monitor;
    activeAbort = controller;
    running = true;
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
      tools: assistantTools(),
      project() {
        monitor.check();
        return deps.commands.getState().history.present;
      },
      apply(call) {
        if (monitor.check()) return { ok: false, message: 'Stopped.' };
        const outcome = applyAssistantCall(deps.commands, call, reply);
        lastProducedProject = deps.commands.getState().history.present;
        return outcome;
      },
      sendRows,
      signal: controller.signal,
      onEvent(event) {
        if (!monitor.check()) handleReplyEvent(replyId, event);
      },
    })
      .then((result) => settleReply(reply, provider, beforeReplyProject, result))
      .catch((cause) => failReplyUnexpectedly(replyId, provider, model, cause))
      .finally(() => {
        monitor.stop();
        if (activeMonitor === monitor) activeMonitor = null;
        if (activeAbort === controller) activeAbort = null;
        running = false;
        persistRecord();
        notify();
      });
  }

  function undo(replyId: string): boolean {
    const state = deps.commands.getState();
    if (running || !isUndoTargetCurrent(undoTarget, state) || undoTarget.replyId !== replyId) {
      if (undoTarget !== null && !isUndoTargetCurrent(undoTarget, state)) {
        undoTarget = null;
        notify();
      }
      return false;
    }
    deps.commands.dispatch({ type: 'undone' });
    undoTarget = null;
    notify();
    return true;
  }

  function applySuggestion(option: string): void {
    if (!suggestions || deps.commands.getState().access === 'viewer') return;
    if (applyWithNotice(deps.commands, suggestionOperation(suggestions.field, option))) {
      suggestions = undefined;
      notify();
    }
  }

  function preview(request: string, context?: SendContext): SentPreview {
    return buildSentPreview({
      project: deps.commands.getState().history.present,
      sendRows,
      connection,
      nativeMessages,
      request,
      context,
    });
  }

  const session: AssistantSession = {
    view,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore,
    connect,
    forget,
    chooseModel,
    setSendRows,
    send,
    stop,
    undo,
    applySuggestion,
    preview,
    dispose,
  };

  editorSyncers.set(session, () => {
    activeMonitor?.check();
    notify();
  });

  return session;
}
