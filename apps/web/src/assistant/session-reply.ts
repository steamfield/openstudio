/** Runs chart replies and preserves their undo targets, retry context and early-ending history. */
import {
  type ReplyEnding,
  type ReplyEvent,
  type ReplyResult,
  runReply,
  SYSTEM_PROMPT,
} from '@openstudio/assistant/loop';
import type { ModelClient, NativeMessage } from '@openstudio/assistant/model-client';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute-schema';
import { SUGGEST_TOOL, type SuggestInput } from '@openstudio/core/assistant/suggest';
import {
  addReplyChange,
  addRequest,
  appendReplyText,
  endReply,
  type ReplyChange,
  startReply,
  type TranscriptEntry,
} from '@openstudio/core/assistant/transcript';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import {
  type AssistantReply,
  applyAssistantCall,
  applyWithNotice,
  loadBoundariesForAssistant,
} from '../editor/commands/run-operation';
import type { EditorState } from '../editor/state/state';
import { endingCopy, endingDetail, UNEXPECTED_STOP_COPY } from './assistant-copy';
import { buildSentPreview, buildTurnMessage } from './assistant-preview';
import type {
  AssistantView,
  ReplyProgress,
  RetryOptions,
  SendContext,
  SentPreview,
} from './assistant-session';
import { allowsSizeEdit, chartReplyTools } from './chart-render';
import { chatMode } from './open-data-revision';
import { targetProblem, targetRefusal } from './request-target';
import type { ReplyHost } from './session-host';

interface UndoTarget {
  replyId: string;
  present: StudioProject;
  beforeProject: StudioProject;
  pastLength: number;
}

/** The status after a tool call settles; the model is reading its result next. */
function progressAfterTool(name: string, ok: boolean): ReplyProgress {
  if (!ok) return 'Retrying';
  if (name === COMPUTE_TOOL.name) return 'Checking the data';
  if (name === SUGGEST_TOOL.name) return 'Thinking';
  return 'Working on the chart';
}

function suggestionOperation(field: SuggestInput['field'], option: string): TypedOperationCall {
  if (field === 'alt') return { name: 'text.setAltText', input: { text: option } };
  const key = field === 'description' ? 'subtitle' : field === 'note' ? 'footer' : 'title';
  return { name: 'text.set', input: { key, text: option } };
}

/** The immutable context of one reply, including the exact request sent to the model. */
interface ReplyTurn {
  reply: AssistantReply;
  client: ModelClient;
  request: string;
  beforeProject: StudioProject;
  conversation: number;
  recordVersion: number;
  model: string;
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

/** The latest unfinished reply and its history note; a reply without edits has no step. */
interface EarlyEndingRecord {
  replyId: string;
  message: NativeMessage;
  client: ModelClient;
  reason: string;
  changes: readonly ReplyChange[];
  outcome: EarlyChangesOutcome;
  step: UndoTarget | null;
}
type EarlyChangesOutcome = 'kept' | 'undone';
/** The edit group a reply records its changes into. */
export function assistantGroup(replyId: string): string {
  return `assistant:${replyId}`;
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
/** Creates the reply controller for a chart session. */
export function createSessionReply(host: ReplyHost) {
  const { state, deps } = host;
  let progress: ReplyProgress = 'Thinking';
  let suggestions: AssistantView['suggestions'];
  let undoTarget: UndoTarget | null = null;
  let earlyEnding: EarlyEndingRecord | null = null;
  const sentContexts = new Map<string, SendContext | undefined>();
  /** Follows editor Undo and Redo without rewriting history after unrelated edits. */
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

  function handleReplyEvent(replyId: string, event: ReplyEvent): void {
    if (state.disposed) return;
    switch (event.type) {
      case 'text':
        progress = 'Writing a reply';
        state.transcript = appendReplyText(state.transcript, replyId, event.delta);
        break;
      case 'change':
        state.transcript = addReplyChange(state.transcript, replyId, event.change);
        break;
      case 'suggestions':
        suggestions = { replyId, field: event.field, options: event.options };
        break;
      default:
        return;
    }
    host.notify();
  }

  /** Records the changes kept by an unfinished reply for the next request. */
  function recordEarlyEnding(
    turn: ReplyTurn,
    reason: string,
    changes: readonly ReplyChange[],
  ): void {
    if (state.conversation !== turn.conversation) return;
    const message = turn.client.assistantMessage(earlyEndingNote(reason, changes, 'kept'));
    earlyEnding = {
      replyId: turn.reply.id,
      message,
      client: turn.client,
      reason,
      changes,
      outcome: 'kept',
      step: undoTarget?.replyId === turn.reply.id ? undoTarget : null,
    };
    state.nativeMessages = [
      ...state.nativeMessages,
      turn.client.userMessage(turn.request),
      message,
    ];
  }

  /** Keeps the model history in step with the changes the author kept. */
  function setEarlyEndingOutcome(replyId: string, outcome: EarlyChangesOutcome): void {
    const record = earlyEnding;
    if (record?.replyId !== replyId || record.outcome === outcome) return;
    const message = record.client.assistantMessage(
      earlyEndingNote(record.reason, record.changes, outcome),
    );
    state.nativeMessages = state.nativeMessages.map((entry) =>
      entry === record.message ? message : entry,
    );
    earlyEnding = { ...record, message, outcome };
  }

  async function settleReply(turn: ReplyTurn, result: ReplyResult): Promise<void> {
    const { ending } = result;
    const provider = turn.client.provider;
    // Every ending keeps the changes that applied, as one step the reply's Undo reverts.
    undoTarget = undoTargetForReply(deps.commands.getState(), turn.reply, turn.beforeProject);
    if (state.conversation === turn.conversation) state.nativeMessages = result.messages;
    // A finished reply's history carries no note of its own, so no older note follows the editor.
    if (ending.kind === 'done' && state.conversation === turn.conversation) earlyEnding = null;
    if (ending.kind !== 'done') recordEarlyEnding(turn, endingReason(ending), result.changes);
    state.transcript = endReply(
      state.transcript,
      turn.reply.id,
      ending.kind,
      endingCopy(ending, provider),
      endingDetail(ending),
    );
    if (ending.kind === 'providerError' && ending.error.kind === 'auth') {
      await host.discardRejectedKey(provider);
    }
  }

  function failReplyUnexpectedly(turn: ReplyTurn, cause: unknown): void {
    undoTarget = undoTargetForReply(deps.commands.getState(), turn.reply, turn.beforeProject);
    console.error('Assistant reply failed unexpectedly.', {
      provider: turn.client.provider,
      model: turn.model,
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
    const changes =
      state.transcript.entries.find(
        (entry): entry is Extract<TranscriptEntry, { role: 'assistant' }> =>
          entry.role === 'assistant' && entry.id === turn.reply.id,
      )?.changes ?? [];
    recordEarlyEnding(turn, 'it stopped on an unexpected error', changes);
    state.transcript = endReply(state.transcript, turn.reply.id, 'failed', UNEXPECTED_STOP_COPY, {
      retryable: true,
    });
  }

  /** Answers a request that can't be sent, so the reason stays in the conversation. */
  function refuseRequest(request: string, problem: string, context?: SendContext): void {
    const replyId = crypto.randomUUID();
    sentContexts.set(replyId, context);
    state.transcript = endReply(
      startReply(
        addRequest(state.transcript, crypto.randomUUID(), request, context?.selected),
        replyId,
      ),
      replyId,
      'failed',
      problem,
    );
    host.persistRecord();
    host.notify();
  }

  function send(request: string, context?: SendContext): void {
    const trimmed = request.trim();
    if (!trimmed) return;
    const target = host.replyTarget();
    if (!target) return;
    const { client, model, project: beforeReplyProject } = target;
    const problem = targetProblem(context, beforeReplyProject);
    if (problem) {
      refuseRequest(trimmed, problem, context);
      return;
    }
    const replyId = crypto.randomUUID();
    const reply: AssistantReply = { id: replyId, recorded: false };
    sentContexts.set(replyId, context);
    let lastProducedProject = beforeReplyProject;
    const { text: userMessageText } = buildTurnMessage(
      beforeReplyProject,
      host.effectiveRows(),
      trimmed,
      context,
      host.sourceAccepted(),
    );
    const turn: ReplyTurn = {
      reply,
      client,
      model,
      request: userMessageText,
      beforeProject: beforeReplyProject,
      conversation: state.conversation,
      recordVersion: state.recordVersion,
    };
    const controller = new AbortController();
    const interrupted = (): boolean => {
      const current = deps.commands.getState();
      // A finished boundary load swaps in an attached copy of the same document: no interruption.
      if (isAttachedCopy(lastProducedProject, current.history.present))
        lastProducedProject = current.history.present;
      if (current.access === 'viewer' || current.history.present !== lastProducedProject)
        controller.abort();
      return controller.signal.aborted;
    };
    state.checkInterruption = interrupted;
    state.activeAbort = controller;
    state.activeReplyId = replyId;
    state.running = true;
    progress = 'Thinking';
    suggestions = undefined;
    state.transcript = startReply(
      addRequest(state.transcript, crypto.randomUUID(), trimmed, context?.selected),
      replyId,
    );
    host.persistRecord();
    host.notify();

    let dataQuestion: string | undefined;
    const { tools, renderChart, targets } = chartReplyTools(host, context);
    void runReply({
      mode: chatMode(beforeReplyProject),
      client,
      model,
      system: SYSTEM_PROMPT,
      messages: state.nativeMessages,
      request: userMessageText,
      tools,
      renderChart,
      project() {
        interrupted();
        return deps.commands.getState().history.present;
      },
      async apply(call) {
        if (interrupted()) return { ok: false, message: 'Stopped.' };
        if (!allowsSizeEdit(host, call, targets))
          return { ok: false, message: 'Choose a selected size and its exact target definition.' };
        const refusal = targetRefusal(call, context);
        if (refusal) return { ok: false, message: refusal };
        const unloaded = await loadBoundariesForAssistant(deps.commands, call);
        if (unloaded) return unloaded;
        if (interrupted()) return { ok: false, message: 'Stopped.' };
        // Apply and record in one synchronous step: anything that checks for an interruption
        // while the edit renders must already see this reply's project as its own.
        const outcome = applyAssistantCall(deps.commands, call, reply);
        lastProducedProject = deps.commands.getState().history.present;
        return outcome;
      },
      sendRows: host.effectiveRows(),
      acceptedPublicSource: state.acceptedPublicSource,
      signal: controller.signal,
      ...host.observe(
        controller,
        (event) => {
          if (!interrupted()) handleReplyEvent(replyId, event);
        },
        (name, ok) => {
          progress = progressAfterTool(name, ok);
        },
      ),
    })
      .then(
        (result) => {
          if (!state.disposed && state.recordVersion === turn.recordVersion) {
            dataQuestion = result.dataQuestion;
            return settleReply(turn, result);
          }
        },
        (cause) => {
          if (!state.disposed && state.recordVersion === turn.recordVersion) {
            failReplyUnexpectedly(turn, cause);
          }
        },
      )
      .finally(() =>
        host.replyFinished(replyId, turn.recordVersion, interrupted() ? undefined : dataQuestion),
      );
  }

  function undo(replyId: string): boolean {
    const editorState = deps.commands.getState();
    if (
      state.disposed ||
      state.running ||
      !isUndoTargetCurrent(undoTarget, editorState) ||
      undoTarget.replyId !== replyId
    ) {
      if (undoTarget !== null && !isUndoTargetCurrent(undoTarget, editorState)) {
        undoTarget = null;
        host.notify();
      }
      return false;
    }
    deps.commands.dispatch({ type: 'undone' });
    undoTarget = null;
    setEarlyEndingOutcome(replyId, 'undone');
    host.notify();
    return true;
  }

  function retry(replyId: string, options: RetryOptions = {}): void {
    // Checked before the undo below, so a retry that could not send never reverts the reply.
    if (!host.replyTarget()) return;
    const index = state.transcript.entries.findIndex((entry) => entry.id === replyId);
    const request = state.transcript.entries[index - 1];
    if (index < 1 || request?.role !== 'you') return;
    if (options.undo && !undo(replyId)) return;
    const context = sentContexts.has(replyId)
      ? sentContexts.get(replyId)
      : request.context === undefined
        ? undefined
        : { selected: request.context };
    send(request.text, context);
  }

  function keepRowsOff(_replyId: string): void {
    throw new Error('not implemented');
  }

  /** Runs when the chart's rows may no longer be sent, by the author's choice or by policy. */
  function rowsRevoked(): void {}

  function applySuggestion(option: string): void {
    if (
      state.disposed ||
      state.connection.state !== 'connected' ||
      !state.connection.model ||
      !suggestions ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    if (applyWithNotice(deps.commands, suggestionOperation(suggestions.field, option))) {
      suggestions = undefined;
      host.notify();
    }
  }

  function preview(request: string, context?: SendContext): SentPreview {
    return buildSentPreview({
      ...chartReplyTools(host, context),
      project: deps.commands.getState().history.present,
      sendRows: host.effectiveRows(),
      sourceAccepted: host.sourceAccepted(),
      connection: state.connection,
      nativeMessages: state.nativeMessages,
      request,
      context,
    });
  }
  function reset() {
    earlyEnding = null;
    suggestions = undefined;
    undoTarget = null;
  }
  function read(editorState: EditorState) {
    const latestReply = state.transcript.entries.findLast((entry) => entry.role === 'assistant');
    const continueReplyId =
      !state.running && latestReply?.status === 'limit' && earlyEnding?.replyId === latestReply.id
        ? latestReply.id
        : undefined;
    const undoReplyId =
      !state.running && isUndoTargetCurrent(undoTarget, editorState)
        ? undoTarget.replyId
        : undefined;
    return { progress, suggestions, continueReplyId, undoReplyId };
  }
  return {
    send,
    undo,
    retry,
    keepRowsOff,
    rowsRevoked,
    applySuggestion,
    preview,
    followEarlyEndingStep,
    reset,
    read,
    clearContexts: () => sentContexts.clear(),
  };
}
