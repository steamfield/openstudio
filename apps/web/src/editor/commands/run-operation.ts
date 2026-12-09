/** Runs editor operations and dispatches their changes and refusal notices. */

import type { ApplyOutcome } from '@openstudio/assistant/loop';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { assistantReplyLabel } from '@openstudio/core/assistant/labels';
import { formatRef } from '@openstudio/core/chart-ref';
import { GeographyLoadError } from '@openstudio/core/errors';
import { needsGeography } from '@openstudio/core/geography/reference';
import { recordOperation } from '@openstudio/core/history';
import {
  applyOperation,
  applyOperations,
  UNEXPECTED_FAILURE_MESSAGE,
} from '@openstudio/core/operations/apply';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { isRepeatRetry, repeatsCause } from '@openstudio/core/operations/repeat-fixes';
import type { OperationCall, OperationResult } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { parseAppRoute } from '../../app/routes';
import {
  attachIfLoaded,
  ensureGeography,
  loadedGeography,
  loadInBackground,
  loadStillApplies,
  unloadedSetFor,
} from '../../charts/geography';
import type { CommandDeps } from './commands';

/**
 * The editor's one writer: applies an operation to the present project and
 * either dispatches `operationApplied` with its label (and shows the
 * operation's notice, when it gave one) or reports why not.
 */

/** Where a refused operation's message goes: the notice row, or a dialog's own field. @throws From the callback. */
export type OperationReport = (message: string) => void;

/** One assistant reply's identity and history-recording state for grouped undo. */
export interface AssistantReply {
  /** Reply identifier; its open edit group is `'assistant:' + id`. */
  readonly id: string;
  /** True once a call in this reply has changed history; stays true across splits. */
  recorded: boolean;
}

/** Why a viewer's edit is refused: its tab never saves, so the edit would only be lost. */
const VIEWER_EDIT_REFUSED = 'This chart is open in another tab. Take over to edit here.';

const ASSISTANT_GROUP_PREFIX = 'assistant:';
const ASSISTANT_SPLIT_SUFFIX = ':split';

/** The browser's clock, id source and loaded map boundaries that every editor operation runs with. */
export const OPERATION_CONTEXT = {
  now: Date.now,
  newId: () => crypto.randomUUID(),
  geography: loadedGeography,
};

/**
 * Runs `apply` on `project` and returns a changed map's project with its boundaries attached when
 * its set has loaded, so the attach lands in the same undo step. A set the calls need that has not
 * loaded is the operation's own refusal; `runOperationWithBoundaries` and `loadBoundariesFor`
 * load it first. The assistant's candidates apply through it too.
 * @throws Never.
 */
export function applyWithBoundaries(
  project: StudioProject,
  apply: () => OperationResult,
): OperationResult {
  const applied = apply();
  if (!applied.ok || applied.project === project) return applied;
  try {
    const attached = attachIfLoaded(applied.project);
    return attached === applied.project ? applied : { ...applied, project: attached };
  } catch (cause) {
    // Unattached is a valid state the author can keep editing; the canvas says so.
    console.error('Could not attach the map boundaries after an edit.', cause);
    return applied;
  }
}

/** The open edit group id shared by every call in one assistant reply. */
function assistantGroup(replyId: string): string {
  return `${ASSISTANT_GROUP_PREFIX}${replyId}`;
}

/** The refusal for an edit from a viewer tab, or null while this tab owns the chart. */
function viewerRefusal(deps: CommandDeps): Extract<OperationResult, { ok: false }> | null {
  if (deps.getState().access !== 'viewer') return null;
  return { ok: false, reason: 'refused', message: VIEWER_EDIT_REFUSED };
}

/** Logs a failure that is a bug, once, naming the operations that were running. */
function logUnexpected(names: string, result: OperationResult): void {
  if (!result.ok && result.reason === 'unexpected') {
    console.error(`Operation ${names} failed`, 'cause' in result ? result.cause : undefined);
  }
}

/**
 * Dispatches a successful result's project when it differs from `project`, then shows its
 * notice in the notice row, which the next notice replaces and a reload clears.
 */
function commit(
  deps: CommandDeps,
  result: OperationResult,
  before: StudioProject,
  group?: string,
  label?: string,
): void {
  if (!result.ok || result.project === before) return;
  deps.dispatch({
    type: 'operationApplied',
    project: result.project,
    label: label ?? result.label,
    group,
  });
  if (result.notice && group === undefined)
    deps.dispatch({ type: 'noticeShown', message: result.notice });
}

/**
 * Applies `call` to the present project with the browser's time and ids, and
 * dispatches `operationApplied` for a new project. Returns the result without
 * showing anything; a viewer's edit is a refused result. A failure that is a
 * bug is logged here, once.
 * @throws Never.
 */
export function applyOperationResult(
  deps: CommandDeps,
  call: OperationCall,
  group?: string,
): OperationResult {
  const refusal = viewerRefusal(deps);
  if (refusal) return refusal;
  const history = deps.getState().history;
  const project = history.present;
  const labelBefore =
    group !== undefined && group === history.group ? history.past.at(-1)?.project : undefined;
  const applied = applyWithBoundaries(project, () =>
    applyOperation(project, call, OPERATION_CONTEXT, labelBefore),
  );
  logUnexpected(call.name, applied);
  commit(deps, applied, project, group);
  return applied;
}

/**
 * Applies one assistant tool call to the present project under the reply's edit group.
 * Labels each call against the present project, keeps the open reply entry's label when
 * extending it, sets `reply.recorded` when history changes, and moves later calls onto
 * `'assistant:' + id + ':split'` if another change closed the reply's group.
 * Returns any operation notice in the outcome instead of dispatching it to the notice row.
 * @throws Never.
 */
export function applyAssistantCall(
  deps: CommandDeps,
  call: OperationCall,
  reply: AssistantReply,
): ApplyOutcome {
  const refusal = viewerRefusal(deps);
  if (refusal) return { ok: false, message: refusal.message };
  const history = deps.getState().history;
  const project = history.present;
  const applied = applyWithBoundaries(project, () =>
    applyOperation(project, call, OPERATION_CONTEXT),
  );
  logUnexpected(call.name, applied);
  if (!applied.ok) return { ok: false, message: applied.message };
  const baseGroup = assistantGroup(reply.id);
  const split = reply.recorded && history.group !== baseGroup;
  const group = split ? `${baseGroup}${ASSISTANT_SPLIT_SUFFIX}` : baseGroup;
  const existingLabel = history.group === group ? history.past.at(-1)?.label : undefined;
  const recordedLabel = existingLabel ?? assistantReplyLabel(applied.label);
  const nextHistory = recordOperation(history, applied.project, recordedLabel, group);
  if (nextHistory !== history) {
    commit(deps, applied, project, group, recordedLabel);
    reply.recorded = split || nextHistory.group === baseGroup;
  }
  const ref = callRef(call, applied.project);
  return {
    ok: true,
    ...(ref ? { ref: formatRef(ref) } : {}),
    label: applied.label,
    ...(applied.notice !== undefined && { notice: applied.notice }),
  };
}

/**
 * Applies `call` and sends a refusal's message to `report`. Returns true on
 * success, or false after `report` receives the message.
 * @throws From the supplied report callback.
 */
export function runOperation(
  deps: CommandDeps,
  call: OperationCall,
  report: OperationReport,
): boolean {
  const result = applyOperationResult(deps, call);
  if (!result.ok) report(result.message);
  return result.ok;
}

/**
 * Applies a change and offers repeat recovery only when it can retry the refused call.
 * @throws Never.
 */
export function applyWithNotice(deps: CommandDeps, call: TypedOperationCall): boolean {
  const result = applyOperationResult(deps, call);
  if (result.ok) return true;
  const error = repeatsCause(result.cause);
  deps.dispatch({
    type: 'noticeShown',
    message: result.message,
    ...(error && isRepeatRetry(call) && { repeats: { error, retry: call } }),
  });
  return false;
}

/**
 * Applies `calls` in order and dispatches the final project as one undo step,
 * labeled `label` or, by default, the first call's label. Returns true on
 * success, or false after `report` receives the first refusal or a viewer's
 * refusal; a refused batch changes nothing.
 * @throws From the supplied report callback.
 */
export function runOperations(
  deps: CommandDeps,
  calls: readonly OperationCall[],
  report: OperationReport,
  label?: string,
): boolean {
  const applied = applyBatchResult(deps, calls, label);
  if (!applied.ok) report(applied.message);
  return applied.ok;
}

/**
 * Applies `calls` as one undo step labeled `label` or the first call's label, and returns the
 * result without showing anything; a refused batch changes nothing. A bug is logged here, once.
 */
function applyBatchResult(
  deps: CommandDeps,
  calls: readonly OperationCall[],
  label?: string,
): OperationResult {
  const refusal = viewerRefusal(deps);
  const project = deps.getState().history.present;
  const applied =
    refusal ??
    applyWithBoundaries(project, () => applyOperations(project, calls, OPERATION_CONTEXT, label));
  logUnexpected(calls.map(({ name }) => name).join(', '), applied);
  commit(deps, applied, project);
  return applied;
}

/** The open chart's id from the route, or null off a chart route. */
function routedChartId(): string | null {
  const route = parseAppRoute(location.hash);
  return route.name === 'chart' ? route.id : null;
}

/**
 * Loads the set `call` on `project` cannot run without, if it has not loaded. Any other call runs
 * on an unattached map, so the set that map waits for only starts loading in the background.
 * @throws {GeographyLoadError} When the needed set's module fails to load.
 * @throws {TypeError} When the loader refuses the set's id, which is a bug.
 */
async function loadNeededSet(project: StudioProject, call: OperationCall): Promise<void> {
  const needed = unloadedSetFor(project, call);
  const waiting = needsGeography(project);
  if (waiting !== undefined && waiting !== needed) loadInBackground(waiting);
  if (needed !== undefined) await ensureGeography(needed);
}

/** Settles with `load`, or as `aborted` as soon as `signal` aborts, whichever comes first. */
function loadedOrAborted(
  load: Promise<void>,
  signal: AbortSignal | undefined,
): Promise<'loaded' | 'aborted'> {
  if (!signal) return load.then(() => 'loaded');
  if (signal.aborted) return Promise.resolve('aborted');
  return new Promise((resolve, reject) => {
    const onAbort = () => resolve('aborted');
    signal.addEventListener('abort', onAbort, { once: true });
    load.then(
      () => {
        signal.removeEventListener('abort', onAbort);
        resolve('loaded');
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/** How {@link runOperationWithBoundaries} runs a press, beyond the call itself. */
export interface BoundaryRunOptions {
  /**
   * Aborting it forgets the press while its set loads: the press resolves `dropped` at once and
   * changes nothing, the load carries on and the set stays loaded, and the same press can wait again.
   */
  signal?: AbortSignal;
  /** Calls applied after `call` in the same undo step, labeled by `call`; all apply or none. */
  alsoApply?: readonly OperationCall[];
}

/** What a press that may wait for map boundaries came to. */
export type BoundaryRun =
  /** Applied as one undo step. */
  | { status: 'applied' }
  /** The operation refused, or this tab is a viewer, or loading failed unexpectedly; show `message` where the press was made. */
  | { status: 'refused'; message: string }
  /** A set would not load; show `message` with Try again where the press was made. */
  | { status: 'not-loaded'; message: string }
  /** The chart changed or closed while the set loaded, or the same press was already waiting: nothing to show. */
  | { status: 'dropped' };

/**
 * The presses waiting for boundaries, by the chart they were made on (null off a chart route),
 * each keyed by its call, so a repeat of the same press on the same chart is ignored.
 */
const waitingPresses = new Map<string | null, Set<string>>();

/** The waiting presses on `chartId`, created on first use. */
function waitingOn(chartId: string | null): Set<string> {
  let presses = waitingPresses.get(chartId);
  if (!presses) {
    presses = new Set();
    waitingPresses.set(chartId, presses);
  }
  return presses;
}

/**
 * Forgets the presses waiting on `chartId`, when the chart closes. A press still loading then
 * resolves `dropped`, since its chart is no longer open.
 */
export function forgetWaitingPresses(chartId: string): void {
  waitingPresses.delete(chartId);
}

/**
 * The outcome for a load that failed: the canvas's sentence for a set that would not load, or
 * the fixed sentence for anything else, which is a bug. Logged here, once.
 */
function failedLoad(
  error: unknown,
  call: OperationCall,
):
  | { kind: 'not-loaded'; message: string; setName: string }
  | { kind: 'unexpected'; message: string } {
  if (error instanceof GeographyLoadError) {
    console.warn(`Could not load the ${error.setName} boundaries for ${call.name}.`, error);
    return { kind: 'not-loaded', message: error.message, setName: error.setName };
  }
  console.error(`Loading map boundaries for ${call.name} failed unexpectedly.`, error);
  return { kind: 'unexpected', message: UNEXPECTED_FAILURE_MESSAGE };
}

/**
 * Applies `call` from a control once the map boundaries it cannot run without have loaded (a set
 * its input names, or the set the map waits for when the call reads its regions); any other call
 * applies at once on the map as it is. While the returned promise is pending the control shows
 * its pending state; the same press on the same chart meanwhile resolves `dropped`. The result
 * applies through `applyOperationResult` as one undo step, and is dropped when the author opened
 * another chart, closed it or edited it while the set loaded. A failed load is logged here, once,
 * and comes back as `not-loaded`, or as `refused` with the fixed sentence when it is a bug.
 * `options` can forget the press while it waits and add calls to the same undo step.
 * @throws Never.
 */
export async function runOperationWithBoundaries(
  deps: CommandDeps,
  call: OperationCall,
  options: BoundaryRunOptions = {},
): Promise<BoundaryRun> {
  const { signal, alsoApply = [] } = options;
  const chartId = routedChartId();
  const presses = waitingOn(chartId);
  const key = JSON.stringify(alsoApply.length ? [call, ...alsoApply] : call);
  if (presses.has(key)) return { status: 'dropped' };
  const started = { chartId, project: deps.getState().history.present };
  presses.add(key);
  const load = loadNeededSet(started.project, call);
  try {
    if ((await loadedOrAborted(load, signal)) === 'aborted') {
      // Nobody waits for this load any more, but a failure is still logged once.
      load.catch((error: unknown) => failedLoad(error, call));
      return { status: 'dropped' };
    }
  } catch (error) {
    const failed = failedLoad(error, call);
    return failed.kind === 'not-loaded'
      ? { status: 'not-loaded', message: failed.message }
      : { status: 'refused', message: failed.message };
  } finally {
    presses.delete(key);
  }
  const open = { chartId: routedChartId(), project: deps.getState().history.present };
  if (!loadStillApplies(started, open)) return { status: 'dropped' };
  const result = alsoApply.length
    ? applyBatchResult(deps, [call, ...alsoApply])
    : applyOperationResult(deps, call);
  return result.ok ? { status: 'applied' } : { status: 'refused', message: result.message };
}

/**
 * Loads the map boundaries `call` on `project` cannot run without, before the caller applies it.
 * Resolves undefined once they have loaded (or when none are needed), or the answer the model
 * reads when they will not: what happened and what to tell the author. Logged here, once.
 * @throws Never.
 */
export async function loadBoundariesFor(
  project: StudioProject,
  call: OperationCall,
): Promise<ApplyOutcome | undefined> {
  try {
    await loadNeededSet(project, call);
    return undefined;
  } catch (error) {
    const failed = failedLoad(error, call);
    if (failed.kind === 'unexpected') return { ok: false, message: failed.message };
    return {
      ok: false,
      message: `The map's boundaries for ${failed.setName} could not be loaded, so nothing changed. Tell the author the map needs a connection, and to ask again once they are online.`,
    };
  }
}

/**
 * Loads the map boundaries an assistant tool call on the present project cannot run without,
 * before the host applies it with `applyAssistantCall`. See {@link loadBoundariesFor}.
 * @throws Never.
 */
export function loadBoundariesForAssistant(
  deps: CommandDeps,
  call: OperationCall,
): Promise<ApplyOutcome | undefined> {
  return loadBoundariesFor(deps.getState().history.present, call);
}
