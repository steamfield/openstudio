/** Searches public data, revises proposals and hands accepted data to the coordinator. */
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { applyOperationResult } from '../editor/commands/run-operation';
import { datasetPageUrl, OpenDataError } from '../opendata/client';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import type { FindDataRequest } from '../opendata/request';
import { endingDetail, findDataEndingCopy, UNEXPECTED_REPLY_COPY } from './assistant-copy';
import type { FindDataView } from './assistant-session';
import { createFindDataRun } from './find-data-run';
import { forgetOpenDataKey, getOpenDataKey, KeyStorageError, keepOpenDataKey } from './keys/vault';
import type { FindDataHost } from './session-host';
/** Creates the public-data controller for a chart session. */
export function createSessionFindData(host: FindDataHost) {
  const { state, deps } = host;
  let findDataView: FindDataView | undefined;
  let findDataRun: ReturnType<typeof createFindDataRun> | undefined;
  let findDataWaitingForOwner = false;
  function updateFindData(next: Partial<FindDataView>): void {
    if (!findDataView) return;
    findDataView = { ...findDataView, ...next };
    host.notify();
  }

  function findData(request: FindDataRequest): void {
    if (state.disposed || state.running) return;
    if (deps.commands.getState().findDataRequest !== request)
      deps.commands.dispatch({ type: 'findDataRequested', request });
    if (deps.commands.getState().findDataRequest !== request) return;
    findDataWaitingForOwner = false;
    state.openingRequest = request;
    findDataRun = undefined;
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
      request: { ...findDataView.request, question: question.trim() },
      steps: [],
      running: false,
      needs: 'send',
    };
    void runFindData(undefined, true);
  }

  function retryFindData(): void {
    if (
      state.disposed ||
      state.running ||
      !findDataView ||
      state.connection.state !== 'connected' ||
      !state.connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    findDataRun = undefined;
    void runFindData(undefined, true);
  }

  async function runFindData(revision?: string, pressed = false): Promise<void> {
    if (state.disposed || state.running || !findDataView) return;
    const pending = findDataView;
    if (pressed) findDataWaitingForOwner = false;
    updateFindData({ completed: undefined, ...(pressed ? { needs: undefined } : {}) });
    const epoch = ++state.findingEpoch;
    const current = () => !state.disposed && state.findingEpoch === epoch;
    try {
      const kept = await getOpenDataKey();
      if (!current() || state.running) return;
      if (!kept) {
        updateFindData({ needs: 'opendata', running: false });
        return;
      }
      if (state.connection.state !== 'connected' || !state.activeClient) {
        updateFindData({ needs: 'model', error: undefined, running: false });
        return;
      }
      if (!pressed || !state.connection.model || deps.commands.getState().access === 'viewer') {
        findDataWaitingForOwner = deps.commands.getState().access === 'viewer';
        updateFindData({
          needs: findDataRun || pending.proposal ? undefined : 'send',
          error: undefined,
          running: false,
        });
        return;
      }
      findDataWaitingForOwner = false;
      const client = state.activeClient;
      const provider = state.connection.key.provider;
      const model = state.connection.model;
      const controller = new AbortController();
      const live = () => current() && !controller.signal.aborted;
      state.activeAbort = controller;
      state.checkInterruption = () => {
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
      state.running = true;
      findDataView = {
        request: pending.request,
        steps: findDataView?.steps ?? [],
        ...(pending.proposal && { proposal: pending.proposal }),
        running: true,
      };
      host.notify();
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
            await host.discardRejectedKey(provider);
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
        if (state.activeAbort === controller) {
          state.activeAbort = null;
          state.checkInterruption = null;
          state.running = false;
        }
        if (current()) updateFindData({ running: false });
        else host.notify();
        void host.refreshUsage();
        host.startRequestedFindData();
        if (current() && findDataWaitingForOwner && deps.commands.getState().access !== 'viewer')
          resumeFindData();
      }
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

  async function connectOpenData(key: string, remember: boolean): Promise<void> {
    if (state.disposed) return;
    try {
      await keepOpenDataKey(key, { remember, hostname: deps.hostname });
      if (state.disposed) return;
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
      state.running ||
      state.disposed ||
      state.connection.state !== 'connected' ||
      !state.connection.model ||
      deps.commands.getState().access === 'viewer'
    )
      return;
    void runFindData(trimmed, true);
  }

  async function useProposal(): Promise<boolean> {
    const pending = findDataView;
    if (state.disposed || state.running || !pending?.proposal) return false;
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
    host.proposalImported();
    return true;
  }
  function reset() {
    findDataView = undefined;
    findDataWaitingForOwner = false;
    findDataRun = undefined;
  }
  function modelDisconnected() {
    if (findDataView && findDataView.needs !== 'opendata') updateFindData({ needs: 'model' });
  }
  function ownerChanged() {
    if (findDataWaitingForOwner && deps.commands.getState().access !== 'viewer') resumeFindData();
  }
  return {
    findData,
    sendFindData,
    retryFindData,
    useProposal,
    reviseProposal,
    connectOpenData,
    resumeFindData,
    reset,
    modelDisconnected,
    ownerChanged,
    read: () => findDataView,
  };
}
