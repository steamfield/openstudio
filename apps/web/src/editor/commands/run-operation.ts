/** Runs editor operations and dispatches their changes and refusal notices. */

import type { ApplyOutcome } from '@openstudio/assistant/loop';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { assistantReplyLabel } from '@openstudio/core/assistant/labels';
import { formatRef } from '@openstudio/core/chart-ref';
import { BUNDLED_GEOGRAPHY_NAMES } from '@openstudio/core/geography/types';
import { recordOperation } from '@openstudio/core/history';
import { applyOperation, applyOperations } from '@openstudio/core/operations/apply';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { isRepeatRetry, repeatsCause } from '@openstudio/core/operations/repeat-fixes';
import type { OperationCall, OperationResult } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { parseAppRoute } from '../../app/routes';
import {
  attachIfLoaded,
  BoundariesNotLoadedError,
  ensureGeography,
  loadedGeography,
  loadStillApplies,
  unloadedSetsFor,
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
 * loaded is the operation's own refusal; `runOperationWithBoundaries` and
 * `applyAssistantCallWithBoundaries` load it first.
 * @throws Never.
 */
function applyWithBoundaries(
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
  const refusal = viewerRefusal(deps);
  const project = deps.getState().history.present;
  const applied =
    refusal ??
    applyWithBoundaries(project, () => applyOperations(project, calls, OPERATION_CONTEXT, label));
  logUnexpected(calls.map(({ name }) => name).join(', '), applied);
  commit(deps, applied, project);
  if (!applied.ok) report(applied.message);
  return applied.ok;
}

/** The open chart's id from the route, or null off a chart route. */
function routedChartId(): string | null {
  const route = parseAppRoute(location.hash);
  return route.name === 'chart' ? route.id : null;
}

/**
 * Loads every set `call` on the present project needs and has not loaded.
 * @throws {BoundariesNotLoadedError} When a set's module fails to load.
 */
async function loadNeededSets(deps: CommandDeps, call: OperationCall): Promise<void> {
  const unloaded = unloadedSetsFor(deps.getState().history.present, [call]);
  await Promise.all(unloaded.map((id) => ensureGeography(id)));
}

/** What a press that may wait for map boundaries came to. */
export type BoundaryRun =
  /** Applied as one undo step. */
  | { status: 'applied' }
  /** The operation refused, or this tab is a viewer; show `message` where the press was made. */
  | { status: 'refused'; message: string }
  /** A set would not load; show `message` with Try again where the press was made. */
  | { status: 'not-loaded'; message: string }
  /** The chart changed or closed while the set loaded, or a press was already waiting: nothing to show. */
  | { status: 'dropped' };

/** The editors with a press waiting for boundaries, keyed by their dispatch, so a second press is ignored. */
const waitingPresses = new WeakSet<CommandDeps['dispatch']>();

/**
 * Applies `call` from a control once the map boundaries it needs have loaded: a set its input
 * names, or the set the open map waits for. While the returned promise is pending the control
 * shows its pending state; a second press meanwhile resolves `dropped`. The result applies
 * through `applyOperationResult` as one undo step, and is dropped when the author opened another
 * chart, closed it or edited it while the set loaded. A load that fails is logged here, once.
 * @throws Never.
 */
export async function runOperationWithBoundaries(
  deps: CommandDeps,
  call: OperationCall,
): Promise<BoundaryRun> {
  if (waitingPresses.has(deps.dispatch)) return { status: 'dropped' };
  const started = { chartId: routedChartId(), project: deps.getState().history.present };
  waitingPresses.add(deps.dispatch);
  try {
    await loadNeededSets(deps, call);
  } catch (error) {
    if (!(error instanceof BoundariesNotLoadedError)) throw error;
    console.warn(`Could not load the ${error.id} boundaries for ${call.name}.`, error);
    return { status: 'not-loaded', message: error.message };
  } finally {
    waitingPresses.delete(deps.dispatch);
  }
  const open = { chartId: routedChartId(), project: deps.getState().history.present };
  if (!loadStillApplies(started, open)) return { status: 'dropped' };
  const result = applyOperationResult(deps, call);
  return result.ok ? { status: 'applied' } : { status: 'refused', message: result.message };
}

/**
 * Loads the map boundaries an assistant tool call needs before the host applies it with
 * `applyAssistantCall`. Resolves undefined once they have loaded, or the answer the model reads
 * when a set will not load: what happened and what to tell the author. Logged here, once.
 * @throws Never.
 */
export async function loadBoundariesForAssistant(
  deps: CommandDeps,
  call: OperationCall,
): Promise<ApplyOutcome | undefined> {
  try {
    await loadNeededSets(deps, call);
    return undefined;
  } catch (error) {
    if (!(error instanceof BoundariesNotLoadedError)) throw error;
    console.warn(`Could not load the ${error.id} boundaries for ${call.name}.`, error);
    const name = BUNDLED_GEOGRAPHY_NAMES[error.id];
    return {
      ok: false,
      message: `The map's boundaries for ${name} could not be loaded, so nothing changed. Tell the author the map needs a connection, and to ask again once they are online.`,
    };
  }
}
