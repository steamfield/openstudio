/** Runs chart replies and preserves their undo targets, retry context and early-ending history. */
import { comparisonAnswer, comparisonTranscript } from '@openstudio/assistant/compare-tool';
import {
  type ReplyEnding,
  type ReplyEvent,
  type ReplyOptions,
  type ReplyResult,
  runReply,
  SYSTEM_PROMPT,
} from '@openstudio/assistant/loop';
import type { ModelClient, NativeMessage } from '@openstudio/assistant/model-client';
import {
  type CompareInput,
  type Comparison,
  compareValues,
} from '@openstudio/core/assistant/compare';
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
import type { FixedCohort } from '../opendata/request';
import { endingCopy, endingDetail, ROWS_NEEDED, UNEXPECTED_STOP_COPY } from './assistant-copy';
import { buildSentPreview, buildTurnMessage } from './assistant-preview';
import type {
  AssistantView,
  ReplyProgress,
  RetryOptions,
  SendContext,
  SentPreview,
} from './assistant-session';
import { allowsSizeEdit, chartReplyTools } from './chart-render';
import { replyMode } from './open-data-revision';
import type { ProposedEdit } from './proposed-edit';
import { previousRequest, ReplyHistory } from './reply-history';
import type { ReplyStatus } from './reply-status';
import { targetProblem, targetRefusal } from './request-target';
import { type RowGrant, sameRowContext } from './row-grant';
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
  author: string;
  cohort?: FixedCohort;
  shareOnce: boolean;
  sendRows: boolean;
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
  let comparisons: AssistantView['comparisons'];
  let undoTarget: UndoTarget | null = null;
  let replyStatus: ReadonlyMap<string, ReplyStatus> | undefined;
  let proposedEdit: ProposedEdit | undefined;
  let earlyEnding: EarlyEndingRecord | null = null;
  let historyContext: RowGrant | undefined;
  let history = new ReplyHistory();
  let hasSharedRows = false;
  /** A one-time answer may quote the rows it read, so it can't outlive the source it came from. */
  let sharedOnce = false;

  function rowContext(project: StudioProject): RowGrant {
    return {
      session: state,
      conversation: state.conversation,
      connection: state.connection,
      project,
    };
  }

  function currentHistory(project: StudioProject) {
    return !historyContext || sameRowContext(historyContext, rowContext(project));
  }

  function outdatedShare(project: StudioProject) {
    return sharedOnce && !currentHistory(project);
  }

  function clearHistory() {
    history = new ReplyHistory();
    historyContext = undefined;
    hasSharedRows = false;
    sharedOnce = false;
  }

  const sentContexts = new Map<string, SendContext | undefined>();
  /** Follows editor Undo and Redo without rewriting history after unrelated edits. */
  function followEarlyEndingStep(state: EditorState): void {
    if (outdatedShare(state.history.present)) clearHistory();
    const step = earlyEnding?.step;
    if (!step) return;
    if (isUndoTargetUndone(step, state)) {
      if (undoTarget?.replyId === step.replyId) undoTarget = null;
      setEarlyEndingOutcome(step.replyId, 'undone');
    } else if (isUndoTargetCurrent(step, state)) {
      setEarlyEndingOutcome(step.replyId, 'kept');
    }
  }

  function showComparison(replyId: string, comparison: Comparison, local: boolean) {
    comparisons = new Map(comparisons).set(replyId, comparison);
    state.transcript = {
      entries: state.transcript.entries.map((entry) => {
        if (entry.role !== 'assistant' || entry.id !== replyId) return entry;
        return local
          ? { ...entry, text: '', comparison: 'local' }
          : { ...entry, text: comparisonTranscript(comparison) };
      }),
    };
  }

  function handleReplyEvent(replyId: string, event: ReplyEvent): void {
    if (state.disposed) return;
    switch (event.type) {
      case 'text':
        progress = 'Writing a reply';
        state.transcript = appendReplyText(state.transcript, replyId, event.delta);
        break;
      case 'comparison':
        showComparison(replyId, event.comparison, event.local);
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
    history.native = [...history.native, turn.client.userMessage(turn.request), message];
  }

  /** Keeps the model history in step with the changes the author kept. */
  function setEarlyEndingOutcome(replyId: string, outcome: EarlyChangesOutcome): void {
    const record = earlyEnding;
    if (record?.replyId !== replyId || record.outcome === outcome) return;
    const message = record.client.assistantMessage(
      earlyEndingNote(record.reason, record.changes, outcome),
    );
    history.native = history.native.map((entry) => (entry === record.message ? message : entry));
    earlyEnding = { ...record, message, outcome };
  }

  /** Keep only text delivered in the final round, never intermediate text, tools or images. */
  function rememberText(turn: ReplyTurn, answer: string, reviewId?: string) {
    if (
      state.disposed ||
      state.recordVersion !== turn.recordVersion ||
      state.conversation !== turn.conversation
    )
      return;
    if (outdatedShare(deps.commands.getState().history.present)) {
      clearHistory();
      return;
    }
    history.remember(turn.client, turn.author, answer, reviewId);
    if (turn.shareOnce || (turn.sendRows && !hasSharedRows)) {
      history.restoreText();
      hasSharedRows = false;
    }
  }

  async function settleReply(turn: ReplyTurn, result: ReplyResult, answer: string): Promise<void> {
    const { ending } = result;
    const provider = turn.client.provider;
    // Every ending keeps the changes that applied, as one step the reply's Undo reverts.
    undoTarget = undoTargetForReply(deps.commands.getState(), turn.reply, turn.beforeProject);
    if (state.conversation === turn.conversation) history.native = result.messages;
    // A finished reply's history carries no note of its own, so no older note follows the editor.
    if (ending.kind === 'done' && state.conversation === turn.conversation) earlyEnding = null;
    if (ending.kind !== 'done') recordEarlyEnding(turn, endingReason(ending), result.changes);
    state.transcript = endReply(
      state.transcript,
      turn.reply.id,
      ending.kind,
      ending.kind === 'failed' && ending.code === 'rowsWithheld'
        ? (host.rowRestriction() ?? ROWS_NEEDED)
        : endingCopy(ending, provider),
      endingDetail(ending),
    );
    rememberText(
      turn,
      ending.kind === 'done' ? answer : '',
      result.dataQuestion ? turn.reply.id : undefined,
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
    rememberText(turn, '');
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

  function start(
    request: string,
    context?: SendContext,
    shareOnce = false,
    unfinished?: string,
  ): void {
    const trimmed = request.trim();
    if (!trimmed) return;
    const target = host.replyTarget();
    if (!target) return;
    if (shareOnce && host.rowRestriction()) return;
    const { client, model, project: beforeReplyProject } = target;
    const problem = targetProblem(context, beforeReplyProject);
    if (problem) {
      refuseRequest(trimmed, problem, context);
      return;
    }
    const sendRows = host.effectiveRows(shareOnce || undefined);
    if (outdatedShare(beforeReplyProject)) clearHistory();
    const { text: userMessageText } = buildTurnMessage(
      beforeReplyProject,
      sendRows,
      unfinished
        ? `${trimmed}\n\nComplete only the unfinished work. Keep these applied changes: ${unfinished}.`
        : trimmed,
      context,
      host.sourceAccepted(),
    );
    runChartReply(
      {
        reply: { id: crypto.randomUUID(), recorded: false },
        client,
        model,
        request: userMessageText,
        author: trimmed,
        cohort: context?.cohort,
        shareOnce,
        sendRows,
        beforeProject: beforeReplyProject,
        conversation: state.conversation,
        recordVersion: state.recordVersion,
      },
      context,
    );
  }

  /** An edit by anyone else interrupts the turn. The reply's own edits keep its permission. */
  function chartAccess(turn: ReplyTurn, controller: AbortController, context?: SendContext) {
    const { reply, sendRows, beforeProject } = turn;
    let scope = rowContext(beforeProject);
    historyContext = scope;
    hasSharedRows = sendRows;
    sharedOnce ||= turn.shareOnce;
    let lastProducedProject = beforeProject;
    const { tools, renderChart, targets } = chartReplyTools(host, context);
    const interrupted = (): boolean => {
      const current = deps.commands.getState();
      // A finished boundary load swaps in an attached copy of the same document: no interruption.
      if (isAttachedCopy(lastProducedProject, current.history.present))
        lastProducedProject = current.history.present;
      if (
        current.access === 'viewer' ||
        current.history.present !== lastProducedProject ||
        (sendRows &&
          (host.rowRestriction() || !sameRowContext(scope, rowContext(current.history.present))))
      )
        controller.abort();
      return controller.signal.aborted;
    };
    const apply: ReplyOptions['apply'] = async (call) => {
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
      scope = rowContext(lastProducedProject);
      historyContext = scope;
      return outcome;
    };
    return { tools, renderChart, apply, interrupted };
  }

  function showRequest(
    turn: ReplyTurn,
    controller: AbortController,
    interrupted: () => boolean,
    context?: SendContext,
  ) {
    const replyId = turn.reply.id;
    sentContexts.set(replyId, context);
    state.checkInterruption = interrupted;
    state.activeAbort = controller;
    state.activeReplyId = replyId;
    state.running = true;
    progress = 'Thinking';
    suggestions = undefined;
    state.transcript = startReply(
      addRequest(state.transcript, crypto.randomUUID(), turn.author, context?.selected),
      replyId,
    );
    host.persistRecord();
    host.notify();
  }

  function runChartReply(turn: ReplyTurn, context?: SendContext) {
    const controller = new AbortController();
    const { tools, renderChart, apply, interrupted } = chartAccess(turn, controller, context);
    showRequest(turn, controller, interrupted, context);
    const replyId = turn.reply.id;
    let answer = '';
    const observer = host.observe(
      controller,
      (event) => {
        if (interrupted()) return;
        if (event.type === 'text') answer += event.delta;
        if (event.type === 'comparison')
          answer = event.local ? '' : comparisonAnswer(event.comparison);
        handleReplyEvent(replyId, event);
      },
      (name, ok) => {
        progress = progressAfterTool(name, ok);
      },
    );
    const pending = runReply({
      mode: replyMode(turn.beforeProject, context),
      client: turn.client,
      model: turn.model,
      system: SYSTEM_PROMPT,
      messages: history.native,
      request: turn.request,
      tools,
      renderChart,
      project() {
        interrupted();
        return deps.commands.getState().history.present;
      },
      apply,
      sendRows: turn.sendRows,
      acceptedPublicSource: state.acceptedPublicSource,
      signal: controller.signal,
      ...observer,
      onTurnStart(round) {
        if (!comparisons?.has(replyId)) answer = '';
        observer.onTurnStart(round);
        interrupted();
      },
    });
    finishChartReply(turn, pending, interrupted, () => answer);
  }

  function finishChartReply(
    turn: ReplyTurn,
    pending: Promise<ReplyResult>,
    interrupted: () => boolean,
    answer: () => string,
  ) {
    let dataQuestion: string | undefined;
    void pending
      .then(
        (result) => {
          if (!state.disposed && state.recordVersion === turn.recordVersion) {
            dataQuestion = result.dataQuestion;
            return settleReply(turn, result, answer());
          }
        },
        (cause) => {
          if (!state.disposed && state.recordVersion === turn.recordVersion) {
            failReplyUnexpectedly(turn, cause);
          }
        },
      )
      .finally(() => {
        host.replyFinished(
          turn.reply.id,
          turn.recordVersion,
          interrupted() || !dataQuestion
            ? undefined
            : { question: dataQuestion, brief: [turn.author], cohort: turn.cohort },
        );
      });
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

  function rowOffer(replyId: string) {
    const entry = state.transcript.entries.findLast((entry) => entry.role === 'assistant');
    return entry?.id === replyId && entry.status === 'failed' && entry.needs === 'rows'
      ? entry
      : undefined;
  }

  function retry(
    previous: NonNullable<ReturnType<typeof previousRequest>>,
    options: RetryOptions = {},
  ): void {
    // Checked before the undo below, so a retry that could not send never reverts the reply.
    if (!host.replyTarget()) return;
    const { request, entry, context } = previous;
    const replyId = entry.id;
    if (options.shareRows && (!rowOffer(replyId) || host.rowRestriction())) return;
    if (options.undo && !undo(replyId)) return;
    const unfinished =
      entry.needs === 'rows' &&
      !options.undo &&
      !(earlyEnding?.replyId === replyId && earlyEnding.outcome === 'undone')
        ? entry.changes.map((change) => change.label).join('; ')
        : undefined;
    start(request.text, context, options.shareRows, unfinished);
  }

  function keepRowsOff(replyId: string): void {
    const entry = rowOffer(replyId);
    if (!entry || state.disposed || state.running || deps.commands.getState().access === 'viewer')
      return;
    state.transcript = endReply(state.transcript, replyId, 'failed', entry.error, {
      detail: entry.detail,
    });
    host.persistRecord();
    host.notify();
  }

  /** Runs when the chart's rows may no longer be sent, by the author's choice or by policy. */
  function rowsRevoked(): void {
    hasSharedRows = false;
    if (state.activeReplyId) state.activeAbort?.abort();
    if (currentHistory(deps.commands.getState().history.present)) history.restoreText();
    else clearHistory();
  }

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
    const editor = deps.commands.getState();
    const project = editor.history.present;
    const canSend = !state.disposed && editor.access !== 'viewer';
    return buildSentPreview({
      ...chartReplyTools(host, context),
      project,
      sendRows: canSend && host.effectiveRows(),
      sourceAccepted: host.sourceAccepted(),
      connection: state.connection,
      nativeMessages: canSend && !outdatedShare(project) ? history.native : [],
      request,
      context,
    });
  }
  function reset() {
    clearHistory();
    earlyEnding = null;
    suggestions = undefined;
    comparisons = undefined;
    undoTarget = null;
    replyStatus = undefined;
    proposedEdit = undefined;
  }

  /** Answers from the open chart in this tab, without a model. */
  function compare(input: CompareInput): void {
    const editor = deps.commands.getState();
    if (state.disposed || state.running || editor.access === 'viewer') return;
    const id = crypto.randomUUID();
    state.transcript = startReply(
      addRequest(state.transcript, crypto.randomUUID(), 'Compare values'),
      id,
    );
    try {
      const outcome = compareValues(editor.history.present, input);
      if (outcome.ok) {
        showComparison(id, outcome.comparison, true);
        state.transcript = endReply(state.transcript, id, 'done');
      } else state.transcript = endReply(state.transcript, id, 'failed', outcome.message);
    } catch (cause) {
      console.error('Assistant comparison failed unexpectedly.', {
        errorClass: cause instanceof Error ? cause.name : typeof cause,
      });
      state.transcript = endReply(state.transcript, id, 'failed', UNEXPECTED_STOP_COPY);
    }
    host.persistRecord();
    host.notify();
  }

  function read(editorState: EditorState) {
    // A one-time share leaves the saved switch off, so it sees no switch transition on policy loss.
    if (hasSharedRows && host.rowRestriction()) rowsRevoked();
    const latestReply = state.transcript.entries.findLast((entry) => entry.role === 'assistant');
    const continueReplyId =
      !state.running && latestReply?.status === 'limit' && earlyEnding?.replyId === latestReply.id
        ? latestReply.id
        : undefined;
    const undoReplyId =
      !state.running && isUndoTargetCurrent(undoTarget, editorState)
        ? undoTarget.replyId
        : undefined;
    return {
      progress,
      suggestions,
      continueReplyId,
      undoReplyId,
      comparisons,
      replyStatus,
      proposedEdit,
    };
  }
  return {
    send: (request: string, context?: SendContext) => start(request, context),
    undo,
    redo: (_replyId: string) => false,
    resolveProposedEdit(_apply: boolean) {},
    retry,
    keepRowsOff,
    rowsRevoked,
    reviewMessage(id: string, text: string) {
      if (state.disposed) return;
      state.transcript = history.reviewMessage(state.transcript, id, text, state.activeClient);
      host.persistRecord();
    },
    applySuggestion,
    compare,
    preview,
    followEarlyEndingStep,
    reset,
    read,
    previous: (id: string) =>
      previousRequest(state.transcript, sentContexts, id, state.continuation),
    clearContexts: () => sentContexts.clear(),
  };
}
