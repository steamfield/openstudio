/**
 * Presses that may wait for a map's boundaries: a control's press that loads the set its call
 * cannot run without before it applies, and the assistant's check that the set has loaded. Moved
 * out of `run-operation.ts`, which re-exports every name here.
 */
import type { ApplyOutcome } from '@openstudio/assistant/loop';
import { GeographyLoadError } from '@openstudio/core/errors';
import { needsGeography } from '@openstudio/core/geography/reference';
import { UNEXPECTED_FAILURE_MESSAGE } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { parseAppRoute } from '../../app/routes';
import {
  ensureGeography,
  loadInBackground,
  loadStillApplies,
  unloadedSetFor,
} from '../../charts/geography';
import type { CommandDeps } from './commands';
import { applyBatchResult, applyOperationResult } from './run-operation';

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
  /** A warning the author already confirmed before choosing boundaries. */
  acknowledgedNotice?: string;
}

/** What a press that may wait for map boundaries came to. */
export type BoundaryRun =
  /** Applied as one undo step. */
  | { status: 'applied' }
  /** The operation refused, or this tab is a viewer, or loading failed unexpectedly; show `message` where the press was made. */
  | { status: 'refused'; message: string }
  /** A set would not load; show `message` with Try again where the press was made. */
  | { status: 'not-loaded'; message: string }
  /**
   * Nothing applied, for `reason`; only `chart-changed` asks the author to press again. A caller
   * that drops a press without running it, because it would change nothing, gives no reason.
   */
  | { status: 'dropped'; reason?: DropReason };

/**
 * Why a press was dropped: `cancelled` when its signal aborted while it waited, `superseded` when
 * the same press on the same chart was already waiting, and `chart-changed` when the chart was
 * edited, closed or swapped for another while the set loaded, including by another press.
 */
export type DropReason = 'cancelled' | 'chart-changed' | 'superseded';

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
 * its pending state; the same press on the same chart meanwhile resolves `dropped` as
 * `superseded`. The result applies through `applyOperationResult` as one undo step, and is dropped
 * as `chart-changed` when the author opened another chart, closed it or edited it (another press
 * included) while the set loaded, or as `cancelled` when `options.signal` aborts first. A failed load is logged here, once,
 * and comes back as `not-loaded`, or as `refused` with the fixed sentence when it is a bug.
 * `options` can forget the press while it waits and add calls to the same undo step.
 * @throws Never.
 */
export async function runOperationWithBoundaries(
  deps: CommandDeps,
  call: OperationCall,
  options: BoundaryRunOptions = {},
): Promise<BoundaryRun> {
  const { signal, alsoApply = [], acknowledgedNotice } = options;
  const chartId = routedChartId();
  const presses = waitingOn(chartId);
  const key = JSON.stringify(alsoApply.length ? [call, ...alsoApply] : call);
  if (presses.has(key)) return { status: 'dropped', reason: 'superseded' };
  const started = { chartId, project: deps.getState().history.present };
  presses.add(key);
  const load = loadNeededSet(started.project, call);
  try {
    if ((await loadedOrAborted(load, signal)) === 'aborted') {
      // Nobody waits for this load any more, but a failure is still logged once.
      load.catch((error: unknown) => failedLoad(error, call));
      return { status: 'dropped', reason: 'cancelled' };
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
  if (!loadStillApplies(started, open)) return { status: 'dropped', reason: 'chart-changed' };
  const result = alsoApply.length
    ? applyBatchResult(deps, [call, ...alsoApply], { acknowledgedNotice })
    : applyOperationResult(deps, call, { acknowledgedNotice });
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
