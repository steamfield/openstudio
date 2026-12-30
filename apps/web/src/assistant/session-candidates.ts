/** Builds chart candidates on scratch projects and applies the chosen candidate as one edit. */
import {
  type ReplyEnding,
  type ReplyResult,
  runReply,
  SYSTEM_PROMPT,
} from '@openstudio/assistant/loop';
import type { ProviderId } from '@openstudio/assistant/model-client';
import { pickedCandidateLabel } from '@openstudio/core/assistant/labels';
import { editorAssistantTools } from '@openstudio/core/assistant/tools';
import type { StudioProject } from '@openstudio/core/project';
import { runOperations } from '../editor/commands/run-operation';
import { endingCopy, ROWS_NEEDED } from './assistant-copy';
import { buildSentPreview, buildTurnMessage } from './assistant-preview';
import type { AssistantView, SentPreview } from './assistant-session';
import { type CandidateBuilder, createCandidateBuilder } from './candidate-builder';
import { NEXT_STEP_SUGGEST_REQUEST } from './chart-request';
import type { CandidatesHost } from './session-host';
import { addUsage } from './session-usage';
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

function candidateTools(request: string) {
  const tools = editorAssistantTools();
  if (request !== NEXT_STEP_SUGGEST_REQUEST) return { mode: 'candidates' as const, tools };
  return {
    mode: 'quick-candidates' as const,
    tools: tools.filter(
      ({ operation }) => operation === 'chartType.choose' || operation === 'text.set',
    ),
  };
}

/** Creates the chart-candidate controller for a chart session. */
export function createSessionCandidates(host: CandidatesHost) {
  const { state, deps } = host;
  let candidates: AssistantView['candidates'];
  let pickedFrom: WeakRef<StudioProject> | undefined;
  function available() {
    if (pickedFrom && pickedFrom.deref() !== deps.commands.getState().history.present) return;
    return candidates;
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
    host.notify();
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
    if (
      candidates?.request === NEXT_STEP_SUGGEST_REQUEST &&
      !builder.finished().length &&
      (ending.kind === 'limit' || ending.kind === 'done')
    ) {
      const local = builder.localSuggestion();
      const reason =
        ending.kind === 'done'
          ? 'The model didn’t suggest a chart.'
          : ending.which === 'maxTokens'
            ? 'The model reached its answer length limit.'
            : 'The model reached the chart suggestion limit.';
      updateCandidates({
        running: false,
        building: undefined,
        items: local ? [local] : [],
        error: local
          ? `${reason} OpenStudio suggested a chart from your columns.`
          : `${reason} OpenStudio couldn’t find a chart for these columns.`,
        tone: 'warning',
        ...(!local && { retry: 'tryAgain' }),
      });
      return;
    }
    if (ending.kind === 'providerError' && ending.error.kind === 'auth') {
      await host.discardRejectedKey(provider);
      if (!current()) return;
    }
    if (ending.kind === 'failed' && ending.code === 'rowsWithheld') {
      updateCandidates({
        running: false,
        building: undefined,
        error: host.rowRestriction() ?? ROWS_NEEDED,
        body: CANDIDATES_UNCHANGED_COPY,
        detail: ending.message,
        tone: 'warning',
      });
      return;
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

  function suggestCharts(request: string): void {
    const trimmed = request.trim();
    if (!trimmed) return;
    const target = host.replyTarget();
    if (!target || state.connection.state !== 'connected') return;
    const { client, model, project: requestProject } = target;
    const provider = state.connection.key.provider;
    const controller = new AbortController();
    const runRecordVersion = state.recordVersion;
    const current = () =>
      !state.disposed &&
      state.recordVersion === runRecordVersion &&
      state.activeAbort === controller;
    const builder = createCandidateBuilder(
      requestProject,
      () => {
        if (current()) updateCandidates({ items: builder.finished() });
      },
      controller.signal,
    );
    const sendRows = host.effectiveRows();
    state.checkInterruption = () => {
      if (deps.commands.getState().access === 'viewer' || (sendRows && host.rowRestriction()))
        controller.abort();
      return controller.signal.aborted;
    };
    state.activeAbort = controller;
    state.running = true;
    pickedFrom = undefined;
    candidates = { request: trimmed, items: [], running: true };
    host.notify();

    const { mode, tools } = candidateTools(trimmed);
    let heading: { title: string; caption: string } | undefined;
    const observed = host.observe(controller, (event) => {
      if (!current() || controller.signal.aborted) return;
      if (event.type === 'candidate') {
        heading = event;
        builder.open(event.title, event.caption);
        updateCandidates({ building: event.title });
      }
    });
    void runReply({
      mode,
      client,
      model,
      system: SYSTEM_PROMPT,
      messages: [],
      request: buildTurnMessage(requestProject, sendRows, trimmed, undefined, host.sourceAccepted())
        .text,
      tools,
      project: builder.project,
      async apply(call) {
        const choice = await builder.apply(call);
        if (
          !choice.ok ||
          mode !== 'quick-candidates' ||
          !heading ||
          call.name !== 'chartType.choose'
        )
          return choice;
        // start_candidate already checked both strings against the request's figures.
        for (const [key, text] of [
          ['title', heading.title],
          ['subtitle', heading.caption],
        ]) {
          const applied = await builder.apply({ name: 'text.set', input: { key, text } });
          if (!applied.ok) return applied;
        }
        return choice;
      },
      sendRows,
      acceptedPublicSource: state.acceptedPublicSource,
      signal: controller.signal,
      ...observed,
      onEvent(event) {
        observed.onEvent(event);
        if (event.type === 'usage' && current() && !controller.signal.aborted && candidates)
          updateCandidates({ usage: addUsage(candidates.usage, event) });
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
        if (state.activeAbort !== controller) return;
        state.checkInterruption = null;
        state.activeAbort = null;
        state.running = false;
        void host.refreshUsage();
        host.startRequestedFindData();
        if (!state.disposed) host.notify();
      });
  }

  function pickCandidate(index: number): boolean {
    const picked = available()?.items[index];
    // A chat reply may be editing the chart; only a suggestion run gives way to a pick.
    if (state.disposed || !candidates || !picked || (state.running && !candidates.running))
      return false;
    if (candidates.running) {
      host.stop();
      state.activeAbort = null;
      state.checkInterruption = null;
      state.running = false;
      candidates = { ...candidates, running: false, building: undefined };
      // The cancelled run's own settle returns early once it is no longer active, so the
      // usage it spent is refreshed here.
      void host.refreshUsage();
    }
    let refusal: string | undefined;
    const before = deps.commands.getState().history.present;
    const ok = runOperations(
      deps.commands,
      picked.calls,
      (message) => {
        refusal = message;
      },
      pickedCandidateLabel(picked.title),
    );
    // Only Undo back to the same project may offer these calls again.
    if (ok) {
      pickedFrom = new WeakRef(before);
      host.notify();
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
    if (state.disposed || !candidates || candidates.running) return;
    candidates = undefined;
    host.notify();
  }
  /**
   * Hides the current error. With no finished charts left to pick, the whole suggestion list
   * closes; a running suggestion or chat reply keeps going either way.
   */
  function dismissCandidateError(): void {
    if (state.disposed || !candidates?.error) return;
    if (candidates.items.length === 0 && !candidates.running) {
      candidates = undefined;
      host.notify();
      return;
    }
    updateCandidates({});
  }

  /** The first request a suggestion run would send for `request`. */
  function preview(request: string): SentPreview {
    const { mode, tools } = candidateTools(request.trim());
    const editor = deps.commands.getState();
    return buildSentPreview({
      candidateMode: mode,
      tools,
      request,
      nativeMessages: [],
      connection: state.connection,
      project: editor.history.present,
      sourceAccepted: host.sourceAccepted(),
      sendRows: editor.access !== 'viewer' && host.effectiveRows(),
    });
  }

  return {
    suggestCharts,
    preview,
    pickCandidate,
    dismissCandidateError,
    clearCandidates,
    read: available,
    reset: () => {
      candidates = undefined;
    },
  };
}
