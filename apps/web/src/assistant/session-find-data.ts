/** Searches public data, revises proposals and hands accepted data to the coordinator. */
import type { ReplyEnding } from '@openstudio/assistant/loop';
import type { ModelClient, ProviderId } from '@openstudio/assistant/model-client';
import { needsGeography } from '@openstudio/core/geography/reference';
import type { StudioProject } from '@openstudio/core/project';
import {
  applyBatchResult,
  applyOperationResult,
  editRefusal,
} from '../editor/commands/run-operation';
import { OpenDataError } from '../opendata/client';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import type { SessionOwner } from '../opendata/pending-owner';
import { forgetPendingRequest } from '../opendata/pending-request';
import type { FindDataRequest } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';
import { endingDetail, findDataEndingCopy, UNEXPECTED_REPLY_COPY } from './assistant-copy';
import type { FindDataView } from './assistant-session';
import {
  approvedOption,
  type DataReview,
  destination,
  type ReviewedOption,
  reviewState,
  sameChart,
  sameSource,
} from './data-review';
import { reviewCopy, reviewSummary } from './data-review-copy';
import { createFindDataRun } from './find-data-run';
import { boundedBrief, previousInstruction, reviewBrief } from './import-handoff';
import { forgetOpenDataKey, getOpenDataKey, KeyStorageError } from './keys/vault';
import { loadReviewMap, reviewProposal, revisionRequest } from './open-data-revision';
import type { DataRevision, FindDataHost } from './session-host';

type ReviewMessage = (text: string) => void;

/** Creates the public-data controller for a chart session. */
export function createSessionFindData(host: FindDataHost) {
  const { state, deps } = host;
  let findDataView: FindDataView | undefined;
  let findDataRun: ReturnType<typeof createFindDataRun> | undefined;
  let findDataWaitingForOwner = false;
  let owner: SessionOwner | undefined;
  let membership: ReturnType<SessionOwner['access']> = 'current';
  let base: StudioProject | undefined;
  let reviewMessage: ReviewMessage | undefined;
  let replacementMessage: ReviewMessage | undefined;
  let plan: DataReview | undefined;
  let plannedFor: string | undefined;
  let runDestination: string | undefined;
  const project = () => deps.commands.getState().history.present;
  const target = () => destination(state.connection, state.organization);
  const viewer = () => deps.commands.getState().access === 'viewer';

  function replaceLater(request: FindDataRequest, message?: ReviewMessage) {
    if (!findDataView?.proposal) return false;
    if (request !== findDataView.replacement) {
      replacementMessage = message;
      updateFindData({ replacement: request });
    }
    return true;
  }

  function resolveReplacement(discard: boolean) {
    const next = findDataView?.replacement;
    if (!next || state.running || state.disposed) return;
    const message = replacementMessage;
    replacementMessage = undefined;
    if (!discard) {
      message?.(reviewCopy.cancelled);
      if (state.openingRequest && deps.commands.getState().findDataRequest === next)
        deps.commands.dispatch({ type: 'findDataRequested', request: state.openingRequest });
      updateFindData({ replacement: undefined });
      return;
    }
    if (next.revision && !revisionRequest(project(), next.question)) {
      message?.(reviewCopy.noQuery);
      return updateFindData({ replacement: undefined, error: reviewCopy.noQuery });
    }
    reviewMessage?.(reviewCopy.discarded);
    reset();
    if (next.revision) reviseData(next.question, undefined, message, next);
    else findData(next);
    host.notify();
  }

  function startRevision({ question, brief, cohort, trend }: DataRevision, message: ReviewMessage) {
    reviseData(question, undefined, message, { brief, cohort, trend });
  }

  function reviseData(
    question: string,
    resume?: FindDataRequest,
    message?: ReviewMessage,
    author: Pick<FindDataRequest, 'brief' | 'cohort' | 'trend'> = {},
  ) {
    const { history, access } = deps.commands.getState();
    const revised = revisionRequest(history.present, question);
    const { brief, cohort, trend } = resume ?? author;
    const request = revised && {
      ...revised,
      ...(brief && { brief }),
      ...(cohort && { cohort }),
      ...(trend && { trend }),
    };
    if (state.disposed || state.running) return;
    if (!request) {
      message?.(reviewCopy.noQuery);
      return updateFindData({ error: reviewCopy.noQuery });
    }
    if (resume && resume.dataset !== request.dataset) return;
    if (!resume && access === 'viewer') return;
    if (replaceLater(request, message)) return;
    reset();
    reviewMessage = message;
    base = history.present;
    findDataView = {
      request,
      steps: [],
      running: false,
      previous: message ? previousInstruction(state.transcript.entries) : undefined,
    };
    void runFindData(undefined, !resume);
  }

  function endReview(keepSearch = false) {
    if (findDataView?.running) state.activeAbort?.abort();
    reset();
    if (!state.openingRequest) return;
    state.openingRequest = null;
    const { chart } = deps.commands;
    if (!keepSearch && chart) forgetPendingRequest(chart.id);
    deps.commands.dispatch({ type: 'findDataCleared' });
  }

  function cancelRevision(keepSearch = false) {
    if (state.disposed || !findDataView) return;
    replacementMessage?.(reviewCopy.cancelled);
    reviewMessage?.(reviewCopy.discarded);
    endReview(keepSearch);
    host.notify();
  }

  function hideReview() {
    if (!findDataView) return;
    updateFindData({ visibility: 'hidden' });
  }

  function reviewContextChanged(next: SessionOwner | null) {
    if (owner && next && next.library !== owner.library) memberChanged();
    if (membership !== 'changed') {
      // Only the opening credential can confirm that a replacement belongs to this member.
      if (next && !owner) owner = next;
      membership = next?.owner === owner?.owner ? 'current' : 'unverified';
    }
    host.notify();
  }

  function memberChanged() {
    if (membership === 'changed') return;
    membership = 'changed';
    host.memberLeft();
  }

  function memberCurrent() {
    return (
      membership === 'current' &&
      !deps.commands.getState().signedOut &&
      (!owner || owner.access() === 'current')
    );
  }

  function sync() {
    if (owner?.access() === 'changed') memberChanged();
    if (!memberCurrent()) {
      state.activeAbort?.abort();
      if (findDataView) endReview();
      return;
    }
    if (!findDataView) return;
    const policy = state.organization;
    if (policy && !policy.ownKeys && (policy.status === 'off' || policy.status === 'noModels')) {
      // The same member can resume the tab's saved search when access returns.
      return endReview(true);
    }
    if (!plan || !base) return;
    const previous = findDataView.review;
    const refusal = editRefusal(deps.commands, plan.options[0]?.calls ?? []);
    const review = reviewState(plan, base, project(), refusal?.message, plannedFor, target());
    if (previous === plan && review !== plan) {
      // A later Undo or lock recovery must not restore a checked removal box.
      plan = { ...plan, options: plan.options.map((option) => ({ ...option })) };
      review.options = plan.options;
    }
    if (
      previous === review ||
      (previous?.status === review.status &&
        previous.reason === review.reason &&
        previous.options === review.options)
    )
      return;
    findDataView = { ...findDataView, review };
  }

  function updateFindData(next: Partial<FindDataView>): void {
    if (!findDataView) return;
    findDataView = { ...findDataView, ...next };
    host.notify();
  }

  function findData(request: FindDataRequest): void {
    if (request.revision) {
      reviseData(request.question, request);
      return;
    }
    if (state.disposed || state.running) return;
    if (replaceLater(request)) return;
    if (deps.commands.getState().findDataRequest !== request)
      deps.commands.dispatch({ type: 'findDataRequested', request });
    if (deps.commands.getState().findDataRequest !== request) return;
    reset();
    base = project();
    state.openingRequest = request;
    findDataView = { request, steps: [], running: false };
    host.notify();
    void runFindData();
  }

  function resumeFindData(): void {
    if (
      findDataView &&
      (findDataView.needs || findDataWaitingForOwner) &&
      !findDataView.running &&
      !state.running
    )
      void runFindData();
  }

  function sendFindData(question: string): void {
    if (
      state.disposed ||
      state.running ||
      findDataView?.needs !== 'send' ||
      !question.trim() ||
      state.connection.state !== 'connected' ||
      !state.connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    findDataRun = undefined;
    findDataView = {
      request: submittedRequest(findDataView.request, question.trim()),
      previous: findDataView.previous,
      steps: [],
      running: false,
      needs: 'send',
    };
    void runFindData(undefined, true);
  }

  function submittedRequest(request: FindDataRequest, question: string) {
    if (!request.revision) return { ...request, question, brief: undefined };
    return {
      ...request,
      question,
      brief: reviewBrief(request, question !== request.question ? question : undefined),
    };
  }

  function retryFindData(): void {
    if (
      state.disposed ||
      state.running ||
      !findDataView?.error ||
      findDataView.needs ||
      state.connection.state !== 'connected' ||
      !state.connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    const followUp = findDataView.pendingFollowUp;
    if (!followUp) findDataRun = undefined;
    void runFindData(followUp, true);
  }

  function readyToSearch(pressed: boolean, key: string | undefined) {
    if (!key) return updateFindData({ needs: 'opendata', running: false });
    const { connection, activeClient } = state;
    if (connection.state !== 'connected' || !activeClient)
      return updateFindData({ needs: 'model', error: undefined, running: false });
    if (pressed && connection.model && !target())
      return updateFindData({ running: false, error: reviewCopy.unavailable });
    if (!pressed || !connection.model || viewer()) {
      findDataWaitingForOwner = viewer();
      return updateFindData({
        needs: findDataRun || findDataView?.proposal ? undefined : 'send',
        error: undefined,
        running: false,
      });
    }
    return {
      key,
      client: activeClient,
      provider: connection.key.provider,
      model: connection.model,
    };
  }

  async function runFindData(revision?: string, pressed = false): Promise<void> {
    sync();
    if (
      state.disposed ||
      state.running ||
      !findDataView ||
      findDataView.running ||
      findDataView.checking
    )
      return;
    if (base && !sameChart(base, project()) && !sameSource(base, project())) {
      if (revision) {
        const { request } = findDataView;
        reviseData(revision, undefined, undefined, {
          brief: reviewBrief(request, revision),
          cohort: request.cohort,
          trend: request.trend,
        });
      }
      return;
    }
    const started = project();
    const requestedTarget = target();
    const epoch = ++state.findingEpoch;
    const current = () => !state.disposed && state.findingEpoch === epoch;
    const unchanged = () => sameChart(started, project()) && requestedTarget === target();
    updateFindData({
      completed: undefined,
      ...(pressed ? { running: true, draft: undefined, reply: undefined, needs: undefined } : {}),
    });
    try {
      const kept = await getOpenDataKey();
      sync();
      if (!current() || state.running) return;
      if (pressed && !unchanged())
        return updateFindData({ running: false, error: reviewCopy.interrupted });
      const credentials = readyToSearch(pressed, kept?.key);
      if (!credentials) return;
      await search(credentials, revision, current, unchanged);
    } catch (error) {
      if (!current()) return;
      if (!(error instanceof KeyStorageError))
        console.error('Finding OpenData failed unexpectedly.', {
          provider:
            state.connection.state === 'connected' ? state.connection.key.provider : undefined,
          errorClass: error instanceof Error ? error.name : typeof error,
        });
      updateFindData({
        running: false,
        error: error instanceof KeyStorageError ? error.message : UNEXPECTED_REPLY_COPY,
      });
    }
  }

  function beginSearch(controller: AbortController, live: () => boolean) {
    if (!findDataView) return;
    findDataWaitingForOwner = false;
    state.activeAbort = controller;
    state.checkInterruption = () => {
      if (viewer()) findDataWaitingForOwner = true;
      if (!live()) controller.abort();
      return controller.signal.aborted;
    };
    state.running = true;
    if (!findDataRun || runDestination !== target()) {
      runDestination = target();
      findDataRun = createFindDataRun(findDataView.request);
      updateFindData({ steps: [] });
    }
    updateFindData({
      needs: undefined,
      error: undefined,
      detail: undefined,
      running: true,
    });
    return findDataRun;
  }

  async function search(
    credentials: { key: string; client: ModelClient; model: string; provider: ProviderId },
    revision: string | undefined,
    current: () => boolean,
    unchanged: () => boolean,
  ) {
    const controller = new AbortController();
    const live = () =>
      current() && !controller.signal.aborted && memberCurrent() && !viewer() && unchanged();
    const run = beginSearch(controller, live);
    if (!run) return;
    if (revision) updateFindData({ pendingFollowUp: revision });
    let proposed: ProposedData | undefined;
    try {
      const { ending } = await run.reply(
        {
          ...credentials,
          project,
          signal: controller.signal,
          onStep(step) {
            if (live()) updateFindData({ steps: [...(findDataView?.steps ?? []), step] });
          },
          onProposal(proposal) {
            if (!live()) return;
            proposed = proposal;
            if (findDataView?.reply !== undefined) updateFindData({ reply: undefined });
          },
          ...host.observe(controller, (event) => {
            if (event.type === 'text' && live() && !proposed)
              updateFindData({ reply: (findDataView?.reply ?? '') + event.delta });
          }),
        },
        revision,
      );
      if (live() && revision && ending.kind === 'done' && findDataView) {
        const { request } = findDataView;
        updateFindData({
          request: { ...request, brief: reviewBrief(request, revision) },
          pendingFollowUp: undefined,
        });
      }
      // Stop preserves the previous review even if the new tool has already returned rows.
      if (proposed && live()) {
        const failure = needsGeography(project()) ? await loadReviewMap(project()) : undefined;
        if (live()) present(proposed, failure);
      }
      if (current() && (live() || ending.kind === 'stopped'))
        await searchEnded(ending, credentials.provider, current);
    } finally {
      finishSearch(controller, current);
    }
  }

  function finishSearch(controller: AbortController, current: () => boolean) {
    if (state.activeAbort === controller) {
      state.activeAbort = null;
      state.checkInterruption = null;
      state.running = false;
    }
    if (current()) {
      if (!findDataView?.proposal) reviewMessage?.(reviewCopy.noResult);
      updateFindData({ running: false });
    } else host.notify();
    void host.refreshUsage();
    host.startRequestedFindData();
    if (current() && findDataWaitingForOwner && !viewer()) resumeFindData();
  }

  async function searchEnded(ending: ReplyEnding, provider: ProviderId, current: () => boolean) {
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
      findDataRun = undefined;
      return updateFindData({
        needs: 'opendata',
        error: ending.cause.kind === 'auth' ? OPENDATA_EXPIRED_COPY : ending.cause.message,
      });
    }
    if (ending.kind === 'providerError' && ending.error.kind === 'auth') {
      await host.discardRejectedKey(provider);
      if (!current()) return;
      if (!findDataView?.proposal) findDataRun = undefined;
      updateFindData({ needs: 'model' });
    }
    const error = findDataEndingCopy(ending, provider);
    if (error !== undefined)
      updateFindData({
        error,
        ...(ending.kind === 'stopped' ? { reply: undefined } : {}),
        ...(ending.kind === 'failed' ? { detail: endingDetail(ending).detail } : {}),
      });
  }

  function reviseProposal(text: string): void {
    const trimmed = text.trim();
    if (
      !trimmed ||
      !findDataView ||
      (!findDataRun && !findDataView.proposal) ||
      state.running ||
      state.disposed ||
      state.connection.state !== 'connected' ||
      !state.connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    void runFindData(trimmed, true);
  }

  function present(proposal: ProposedData, failure?: string) {
    if (!findDataView) return;
    base = project();
    plannedFor = target();
    plan = failure
      ? { status: 'refused', reason: failure, options: [], recheck: true }
      : reviewProposal(
          base,
          proposal,
          !!findDataView.request.revision,
          findDataView.request.cohort,
          host.sourceAccepted(),
          findDataView.request.trend,
        );
    reviewMessage?.(reviewSummary(plan));
    updateFindData({
      proposal,
      review: plan,
      checking: false,
      visibility: findDataView.visibility ?? 'open',
    });
  }

  async function checkReview() {
    const pending = findDataView;
    if (
      state.disposed ||
      state.running ||
      !base ||
      !pending?.proposal ||
      pending.checking ||
      pending.running ||
      viewer() ||
      !target()
    )
      return;
    const started = project();
    if (!sameChart(base, started) && !sameSource(base, started)) return;
    const epoch = state.findingEpoch;
    const requestedTarget = target();
    updateFindData({ checking: true });
    const failure = await loadReviewMap(started);
    sync();
    if (epoch !== state.findingEpoch || state.disposed) return;
    if (!sameChart(started, project()) || requestedTarget !== target() || viewer()) {
      updateFindData({ checking: false });
      return;
    }
    present(pending.proposal, failure);
  }

  function refuse(reason: string, checked?: DataReview) {
    plan = {
      status: 'refused',
      options: [],
      reason,
      recheck: true,
      ...(checked?.scope && { scope: checked.scope }),
      ...(checked?.changedCohort && { changedCohort: true }),
    };
    reviewMessage?.(reviewSummary(plan));
    updateFindData({ review: plan });
    return false;
  }

  async function useProposal(option?: ReviewedOption, approved = false): Promise<boolean> {
    sync();
    const pending = findDataView;
    if (
      state.disposed ||
      state.running ||
      !pending?.proposal ||
      !pending.review ||
      pending.needs ||
      pending.running ||
      pending.checking ||
      pending.draft?.trim() ||
      pending.visibility === 'hidden' ||
      pending.replacement
    )
      return false;
    if (viewer()) {
      updateFindData({ error: reviewCopy.viewer });
      return false;
    }
    const choice = approvedOption(pending.review, option, approved);
    if (!choice) return false;
    const brief = boundedBrief(reviewBrief(pending.request));
    if (!brief) return false;
    const before = project();
    const fresh = reviewProposal(
      project(),
      pending.proposal,
      !!pending.request.revision,
      pending.request.cohort,
      host.sourceAccepted(),
      pending.request.trend,
    );
    const match = fresh.options.find((item) => item.route === choice.route);
    if (!match || match.signature !== choice.signature || fresh.reason !== pending.review.reason)
      return refuse(!match && fresh.reason ? fresh.reason : reviewCopy.changed, fresh);
    plan = { status: 'accepted', reason: reviewCopy.accepted, options: [] };
    const applied =
      match.calls.length === 1
        ? applyOperationResult(deps.commands, match.calls[0])
        : applyBatchResult(deps.commands, match.calls, { label: 'Use OpenData data' });
    if (!applied.ok) return refuse(applied.message);
    host.proposalImported(before, brief, pending.proposal.result.columns.length);
    return true;
  }

  /** What Send would transmit from the open search or review. */
  function preview(text: string) {
    if (!findDataView) return { parts: [] };
    const { request, needs } = findDataView;
    const fresh = needs === 'send';
    const run =
      !fresh && findDataRun && runDestination === target()
        ? findDataRun
        : createFindDataRun(fresh ? { ...request, question: text.trim() } : request);
    return run.preview(state.connection, project(), fresh ? undefined : text.trim());
  }

  function reset() {
    state.findingEpoch++;
    base = undefined;
    plan = undefined;
    reviewMessage = undefined;
    replacementMessage = undefined;
    plannedFor = undefined;
    runDestination = undefined;
    findDataView = undefined;
    findDataWaitingForOwner = false;
    findDataRun = undefined;
  }

  function stopPending() {
    if (!findDataView?.running || state.connection.state !== 'connected') return;
    state.findingEpoch++;
    if (!findDataView.proposal) reviewMessage?.(reviewCopy.noResult);
    updateFindData({
      running: false,
      error: findDataEndingCopy({ kind: 'stopped' }, state.connection.key.provider),
    });
  }

  function openDataDisconnected() {
    if (!findDataView || state.disposed) return;
    const { request, running } = findDataView;
    if (running) state.activeAbort?.abort();
    reviewMessage?.(reviewCopy.discarded);
    reset();
    base = project();
    findDataView = { request, running: false, steps: [], needs: 'opendata' };
    host.notify();
  }

  function modelDisconnected() {
    if (findDataView && findDataView.needs !== 'opendata') updateFindData({ needs: 'model' });
  }

  function editorChanged() {
    if (
      base &&
      !sameChart(base, project()) &&
      !findDataView?.proposal &&
      findDataView?.request.revision
    )
      return cancelRevision();
    if (findDataView?.error === reviewCopy.noQuery && project().dataOrigin)
      updateFindData({ error: undefined });
    if (!viewer() && findDataView?.error === reviewCopy.viewer)
      updateFindData({ error: undefined });
    if (findDataWaitingForOwner && deps.commands.getState().access !== 'viewer') resumeFindData();
  }
  return {
    findData,
    sendFindData,
    retryFindData,
    useProposal,
    reviseProposal,
    resumeFindData,
    reset,
    endReview,
    modelDisconnected,
    openDataDisconnected,
    stopPending,
    editorChanged,
    startRevision,
    preview,
    cancelRevision,
    reviewContextChanged,
    memberCurrent,
    hideReview,
    openReview: () => updateFindData({ visibility: 'open' }),
    confirmBrief(brief: string[]) {
      if (!findDataView?.proposal || state.running || viewer() || !boundedBrief(brief)) return;
      updateFindData({
        request: { ...findDataView.request, brief: [...brief] },
        previous: undefined,
      });
    },
    editReview: (draft: string) => updateFindData({ draft }),
    checkReview,
    resolveReplacement,
    sync,
    read: () => findDataView,
  };
}
