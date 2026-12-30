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
  addDivider,
  addReplyChange,
  addRequest,
  appendReplyText,
  endReply,
  type ReplyChange,
  startReply,
  type TranscriptEntry,
} from '@openstudio/core/assistant/transcript';
import { sameJson } from '@openstudio/core/document';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { flushSync } from 'react-dom';
import {
  type AssistantReply,
  applyOperationResult,
  editRefusal,
  loadBoundariesForAssistant,
  reportOperationFailure,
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
import { ColorReviews, runReplyEdit } from './proposed-edit';
import { previousRequest, ReplyHistory } from './reply-history';
import { ReplySteps, stopCause, stopCauses } from './reply-status';
import { targetProblem, targetRefusal } from './request-target';
import { type RowGrant, sameRowContext } from './row-grant';
import type { ReplyHost } from './session-host';

/** The status after a tool call settles; the model is reading its result next. */
function progressAfterTool(name: string, ok: boolean): ReplyProgress {
  if (!ok) return 'Retrying';
  if (name === COMPUTE_TOOL.name) return 'Checking the data';
  if (name === SUGGEST_TOOL.name) return 'Thinking';
  return 'Working on the chart';
}

// A tool's field identifies where the text would go, not what the author asked to choose.
const textRequests = {
  title: /\b(titles?|headlines?)\b/i,
  description: /\b(descriptions?|subtitles?)\b/i,
  note: /\b(notes?|footers?)\b/i,
  alt: /\balt(ernative)?[ -]?text\b/i,
};

function suggestionOperation(field: SuggestInput['field'], option: string): TypedOperationCall {
  if (field === 'alt') return { name: 'text.setAltText', input: { text: option } };
  const key = field === 'description' ? 'subtitle' : field === 'note' ? 'footer' : 'title';
  return { name: 'text.set', input: { key, text: option } };
}

/** The immutable context of one reply, including the exact request sent to the model. */
interface ReplyTurn {
  reply: AssistantReply;
  kept: OperationCall[];
  applied: OperationCall[];
  client: ModelClient;
  request: string;
  historyText: string;
  author: string;
  cohort?: FixedCohort;
  trend?: true;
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
      if (ending.cause === 'review') return ending.message.replace(/\.$/, '');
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
  applied: OperationCall[];
}
type EarlyChangesOutcome = 'kept' | 'undone';
/** The edit group a reply records its changes into. */
export function assistantGroup(replyId: string): string {
  return `assistant:${replyId}`;
}

/** Creates the reply controller for a chart session. */
export function createSessionReply(
  host: ReplyHost,
  unfinishedRequest: (request: string, context?: SendContext) => string | undefined,
) {
  const { state, deps } = host;
  let progress: ReplyProgress = 'Thinking';
  let suggestions: AssistantView['suggestions'];
  let comparisons: AssistantView['comparisons'];
  // The table reads the prepared rows, which a recipe can change without touching the source.
  let byRows = new WeakMap<StudioProject['spec']['data'], AssistantView['comparisons']>();
  let steps = new ReplySteps();
  const reviews = new ColorReviews();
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
  function followHistory(editor: EditorState): void {
    if (outdatedShare(editor.history.present)) clearHistory();
    if (editor.access !== 'viewer') {
      const transcript = steps.withReversals(state.transcript, editor.history);
      if (transcript !== state.transcript) {
        state.transcript = transcript;
        host.persistRecord();
      }
    }
    if (!earlyEnding) return;
    const status = steps.read(state.transcript, editor.history).get(earlyEnding.replyId);
    if (status?.kind === 'undone') setEarlyEndingOutcome(earlyEnding.replyId, 'undone');
    if (status?.kind === 'redone') setEarlyEndingOutcome(earlyEnding.replyId, 'kept');
  }

  function showComparison(replyId: string, comparison: Comparison, local: boolean) {
    const rows = deps.commands.getState().history.present.spec.data;
    comparisons = new Map(byRows.get(rows)).set(replyId, comparison);
    byRows.set(rows, comparisons);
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
        state.transcript = appendReplyText(
          state.transcript,
          replyId,
          event.delta,
          event.newParagraph,
        );
        break;
      case 'comparison':
        showComparison(replyId, event.comparison, event.local);
        break;
      case 'change':
        state.transcript = addReplyChange(state.transcript, replyId, event.change);
        break;
      case 'suggestions': {
        const request = state.transcript.entries.at(-2);
        const textChoice =
          request?.role === 'you' &&
          textRequests[event.field].test(request.text) &&
          !/\b(?:charts|chart (?:ideas|types|options|suggestions))\b/i.test(request.text);
        suggestions = {
          replyId,
          field: textChoice ? event.field : undefined,
          options: event.options,
        };
        break;
      }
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
      applied: [...turn.kept, ...turn.applied],
    };
    history.native = [...history.native, turn.client.userMessage(turn.historyText), message];
  }

  /** Keeps the model history in step with the changes the author kept. */
  function setEarlyEndingOutcome(replyId: string, outcome: EarlyChangesOutcome): void {
    const record = earlyEnding;
    if (record?.replyId !== replyId || record.outcome === outcome) return;
    const message = record.client.assistantMessage(
      earlyEndingNote(record.reason, record.changes, outcome),
    );
    history.replace(record.message, message);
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
    const editNote =
      earlyEnding?.replyId === turn.reply.id && earlyEnding.changes.length
        ? earlyEnding.message
        : undefined;
    history.remember(turn.reply.id, turn.client, turn.author, answer, reviewId, editNote);
    if (turn.shareOnce || (turn.sendRows && !hasSharedRows)) {
      history.restoreText();
      hasSharedRows = false;
    }
  }

  async function settleReply(turn: ReplyTurn, result: ReplyResult, answer: string): Promise<void> {
    const { ending } = result;
    const stopped = ending.kind === 'stopped' ? state.activeAbort?.signal.reason : undefined;
    const reason = stopped instanceof DOMException ? stopCause(stopped.message) : undefined;
    const provider = turn.client.provider;
    if (state.conversation === turn.conversation) {
      // Recheck the saved words on each Send. Clear or a destination change must retire them.
      if (ending.kind === 'done' && turn.historyText !== turn.request)
        result.messages[history.native.length] = turn.client.userMessage(turn.historyText);
      history.native = result.messages;
    }
    // A finished reply's history carries no note of its own, so no older note follows the editor.
    if (ending.kind === 'done' && state.conversation === turn.conversation) earlyEnding = null;
    if (ending.kind !== 'done')
      recordEarlyEnding(turn, reason?.slice(0, -1) ?? endingReason(ending), result.changes);
    if (ending.kind === 'refused' && answer && !comparisons?.has(turn.reply.id)) {
      state.transcript = {
        entries: state.transcript.entries.map((entry) => {
          if (entry.id !== turn.reply.id || entry.role !== 'assistant') return entry;
          return { ...entry, text: entry.text.slice(0, -answer.length).replace(/\n\n$/, '') };
        }),
      };
    }
    state.transcript = endReply(
      state.transcript,
      turn.reply.id,
      ending.kind,
      ending.kind === 'failed' && ending.code === 'rowsWithheld'
        ? (host.rowRestriction() ?? ROWS_NEEDED)
        : (reason ?? endingCopy(ending, provider, turn.sendRows)),
      ending.kind === 'refused'
        ? { detail: ending.detail || answer || undefined }
        : endingDetail(ending),
    );
    if (ending.kind === 'hostEnded' && ending.cause === 'review')
      followHistory(deps.commands.getState());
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

  function rememberRequest(replyId: string, context?: SendContext) {
    sentContexts.set(replyId, context);
    // Mark ordinary chat alongside a receipt too, even when its words match the brief.
    state.requestMode = context?.continuation
      ? { replyId, kind: 'continuation' }
      : context?.reviewSizes
        ? { replyId, kind: 'sizeReview' }
        : state.continuation
          ? { replyId, kind: 'edit' }
          : undefined;
  }

  /** Answers a request that can't be sent, so the reason stays in the conversation. */
  function refuseRequest(request: string, problem: string, context?: SendContext): void {
    const replyId = crypto.randomUUID();
    reviews.clear();
    rememberRequest(replyId, context);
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

  function withStatus(request: string) {
    const { history: editor } = deps.commands.getState();
    if (outdatedShare(editor.present)) return request;
    return history.withStatus(request, steps.read(state.transcript, editor), earlyEnding?.replyId);
  }

  function start(
    request: string,
    context?: SendContext,
    shareOnce = false,
    unfinished?: string,
    kept: OperationCall[] = [],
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
    const { text: userMessageText, historyText } = buildTurnMessage(
      beforeReplyProject,
      sendRows,
      withStatus(
        unfinished
          ? `${trimmed}\n\nComplete only the unfinished work. Keep these applied changes: ${unfinished}.`
          : trimmed,
      ),
      context,
      host.sourceAccepted(),
      unfinishedRequest(trimmed, context),
    );
    runChartReply(
      {
        reply: { id: crypto.randomUUID(), recorded: false },
        kept,
        applied: [],
        client,
        model,
        request: userMessageText,
        historyText,
        author: trimmed,
        cohort: context?.cohort,
        trend: context?.trend,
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
      if (reviews.replyId === reply.id) return controller.signal.aborted;
      const current = deps.commands.getState();
      // A finished boundary load swaps in an attached copy of the same document: no interruption.
      if (isAttachedCopy(lastProducedProject, current.history.present))
        lastProducedProject = current.history.present;
      if (current.access === 'viewer')
        controller.abort(new DOMException(stopCauses.viewer, 'AbortError'));
      else if (current.history.present !== lastProducedProject)
        controller.abort(new DOMException(stopCauses.edit, 'AbortError'));
      else if (
        sendRows &&
        (host.rowRestriction() || !sameRowContext(scope, rowContext(current.history.present)))
      )
        controller.abort();
      return controller.signal.aborted;
    };
    function commit(run: () => ReturnType<typeof runReplyEdit>, ticks: boolean) {
      // Record our project before the render checks for an external edit.
      const record = () => {
        const result = run();
        lastProducedProject = deps.commands.getState().history.present;
        scope = rowContext(lastProducedProject);
        historyContext = scope;
        return result;
      };
      // Tick results need the new layout before the next request goes to the model.
      return ticks ? flushSync(record) : record();
    }
    const kept = (call: OperationCall) => turn.kept.some((previous) => sameJson(previous, call));
    const canPreview = (call: OperationCall) =>
      allowsSizeEdit(host, call, targets) &&
      !targetRefusal(call, context) &&
      !editRefusal(deps.commands, [call]) &&
      !kept(call);
    const apply: ReplyOptions['apply'] = async (call, next) => {
      if (interrupted()) return { ok: false, message: 'Stopped.' };
      if (!allowsSizeEdit(host, call, targets))
        return { ok: false, message: 'Choose a selected size and its exact target definition.' };
      const refusal = targetRefusal(call, context);
      if (refusal) return { ok: false, message: refusal };
      if (kept(call))
        return { ok: true, label: 'Already applied before this retry.', alreadyApplied: true };
      const unloaded = await loadBoundariesForAssistant(deps.commands, call);
      if (unloaded) return unloaded;
      if (interrupted()) return { ok: false, message: 'Stopped.' };
      const ticks = call.name === 'axis.setTickCount' || call.name === 'axis.setTickStep';
      const review = reviews.check(host, reply, turn.author, call, next, canPreview);
      let outcome = commit(() => runReplyEdit(host, steps, reply, call, review), ticks);
      if (reviews.replyId === reply.id) {
        const approved = await reviews.wait(host, controller.signal);
        outcome = commit(() => reviews.apply(host, steps, approved, context), ticks);
      }
      if (!outcome.ok) return outcome;
      turn.applied.push(call);
      if (ticks && isPlainObject(call.input)) {
        const { axis } = call.input;
        const summary = (axis === 'x' || axis === 'y') && deps.previewLabelNotice?.(axis);
        if (summary)
          return { ...outcome, notice: [outcome.notice, summary].filter(Boolean).join(' ') };
      }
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
    reviews.clear();
    rememberRequest(replyId, context);
    state.checkInterruption = interrupted;
    state.activeAbort = controller;
    state.activeReplyId = replyId;
    state.running = true;
    progress = 'Thinking';
    suggestions = undefined;
    if (
      !history.native.length &&
      state.transcript.entries.some(
        (entry) =>
          entry.role === 'divider' ||
          (entry.role === 'assistant' && !entry.id.startsWith('comparison:')),
      )
    )
      state.transcript = addDivider(
        state.transcript,
        crypto.randomUUID(),
        'Earlier messages weren’t sent.',
      );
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
        if (event.type === 'text') {
          if (!event.delta) return;
          if (!answer || event.newParagraph) event = { ...event, newParagraph: true };
          answer = event.newParagraph ? event.delta : answer + event.delta;
        }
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
            steps.finish(turn.reply.id, deps.commands.getState().history);
            dataQuestion = result.dataQuestion;
            return settleReply(turn, result, answer());
          }
        },
        (cause) => {
          if (!state.disposed && state.recordVersion === turn.recordVersion) {
            steps.finish(turn.reply.id, deps.commands.getState().history);
            failReplyUnexpectedly(turn, cause);
          }
        },
      )
      .finally(() => {
        const { cohort, trend } = turn;
        host.replyFinished(
          turn.reply.id,
          turn.recordVersion,
          interrupted() || !dataQuestion
            ? undefined
            : { question: dataQuestion, brief: [turn.author], cohort, trend },
        );
      });
  }

  function step(replyId: string, action: 'undo' | 'redo'): boolean {
    const editor = deps.commands.getState();
    if (state.disposed || state.running || editor.access === 'viewer') return false;
    if (steps.read(state.transcript, editor.history).get(replyId)?.action !== action) return false;
    deps.commands.dispatch({ type: action === 'undo' ? 'undone' : 'redone' });
    followHistory(deps.commands.getState());
    host.notify();
    return true;
  }
  function undo(replyId: string) {
    return step(replyId, 'undo');
  }

  function resolveProposedEdit(approve: boolean) {
    reviews.resolve(approve);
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
    const status = steps.read(state.transcript, deps.commands.getState().history).get(replyId);
    const kept =
      !options.undo &&
      earlyEnding?.replyId === replyId &&
      earlyEnding.outcome === 'kept' &&
      status?.kind !== 'superseded'
        ? earlyEnding.applied
        : [];
    start(request.text, context, options.shareRows, unfinished, kept);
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
      !suggestions?.field ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    if (state.running || !suggestions.options.includes(option)) return;
    const call = suggestionOperation(suggestions.field, option);
    const result = applyOperationResult(deps.commands, call);
    if (!result.ok) {
      reportOperationFailure(deps.commands, call, result);
      return;
    }
    state.transcript = addReplyChange(state.transcript, suggestions.replyId, {
      operation: call.name,
      label: result.label,
    });
    suggestions = undefined;
    host.persistRecord();
    host.notify();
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
      request: canSend ? withStatus(request) : request,
      unfinished: canSend ? unfinishedRequest(request, context) : undefined,
      context,
    });
  }
  function reset(keepComparisons = false) {
    if (!keepComparisons) byRows = new WeakMap();
    clearHistory();
    earlyEnding = null;
    suggestions = undefined;
    comparisons = undefined;
    reviews.clear();
  }

  /** Answers from the open chart in this tab, without a model. */
  function compare(input: CompareInput): void {
    const editor = deps.commands.getState();
    if (state.disposed || state.running || editor.access === 'viewer') return;
    // Keep local actions distinct from an author who typed the same words, even after reload.
    const id = `comparison:${crypto.randomUUID()}`;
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
    comparisons = byRows.get(editorState.history.present.spec.data);
    const replyStatus = steps.read(state.transcript, editorState.history);
    const proposedEdit = reviews.read(editorState, state.connection);
    const undoReplyId =
      !state.running && editorState.access !== 'viewer'
        ? [...replyStatus].find(([, status]) => status.action === 'undo')?.[0]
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

  function clearRequests() {
    sentContexts.clear();
    state.requestMode = undefined;
  }

  return {
    send: (request: string, context?: SendContext) => start(request, context),
    undo,
    redo: (id: string) => step(id, 'redo'),
    resolveProposedEdit,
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
    followHistory,
    reset,
    read,
    previous: (id: string) =>
      id.startsWith('comparison:')
        ? undefined
        : previousRequest(
            state.transcript,
            sentContexts,
            id,
            state.continuation,
            state.requestMode,
          ),
    recordImport(id: string, text: string, before: StudioProject, after: StudioProject) {
      steps.recordImport(id, text, before, after);
      clearRequests();
    },
    clearContexts: () => {
      clearRequests();
      steps = new ReplySteps();
    },
  };
}
