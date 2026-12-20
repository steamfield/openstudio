/**
 * The per-claim state machine behind `claimChart`: lock requests, promotion of a
 * waiting viewer, the flush handshake before a steal, and release.
 */

import { scopedName } from '../store/library-scope';
import type { ChartLockDeps, ChartLockRole } from './chart-lock';
import { LIBRARY_CHANNEL } from './library-events';

const LOCK_PREFIX = 'openstudio.chart.';
const FLUSH_TIMEOUT_MS = 1_000;

/** Reference counts for charts currently owned by this tab through `navigator.locks`. */
export const localOwnerCounts = new Map<string, number>();

/** The Web Lock name for chart `id` in this tab's active library. */
export function lockName(id: string): string {
  return scopedName(`${LOCK_PREFIX}${id}`);
}

/** This browser's lock manager, or undefined where Web Locks are unavailable. */
export function defaultLocks(): LockManager | undefined {
  return typeof navigator !== 'undefined' ? navigator.locks : undefined;
}

function isAbortError(error: unknown): boolean {
  return (error instanceof DOMException || error instanceof Error) && error.name === 'AbortError';
}

/** Whether a channel message is the `flush` or `flushed` message for chart `id`. */
export function isLockMessage(data: unknown, type: 'flush' | 'flushed', id: string): boolean {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as { type?: unknown; id?: unknown };
  return candidate.type === type && candidate.id === id;
}

/** Adds `listener` to `set` and returns the function that removes it. */
export function addListener<T>(set: Set<T>, listener: T): () => void {
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

function waitForFlushed(channel: BroadcastChannel, id: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      channel.removeEventListener('message', onMessage);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const onMessage = (event: MessageEvent) => {
      if (isLockMessage(event.data, 'flushed', id)) finish();
    };
    const timer = setTimeout(finish, FLUSH_TIMEOUT_MS);
    channel.addEventListener('message', onMessage);
    signal.addEventListener('abort', finish, { once: true });
    channel.postMessage({ type: 'flush', id });
  });
}

/** Everything one claim tracks about its lock, its listeners and its channel. */
export interface LockState {
  id: string;
  name: string;
  locks: LockManager;
  usesDefaultLocks: boolean;
  channel: BroadcastChannel | undefined;
  ownsChannel: boolean;
  role: ChartLockRole;
  released: boolean;
  activeHold: PromiseWithResolvers<void> | null;
  waitController: AbortController | null;
  releaseController: AbortController;
  inFlightTakeOver: Promise<void> | null;
  gained: Set<() => void>;
  lost: Set<() => void>;
  flush: Set<() => Promise<void>>;
}

/** A viewer-role state for chart `id`, opening its own library channel unless `deps` gives one. */
export function createLockState(
  id: string,
  locks: LockManager,
  usesDefaultLocks: boolean,
  deps: ChartLockDeps | undefined,
): LockState {
  const ownsChannel = !deps?.channel && typeof BroadcastChannel !== 'undefined';
  return {
    id,
    name: lockName(id),
    locks,
    usesDefaultLocks,
    channel: ownsChannel ? new BroadcastChannel(scopedName(LIBRARY_CHANNEL)) : deps?.channel,
    ownsChannel,
    role: 'viewer',
    released: false,
    activeHold: null,
    waitController: null,
    releaseController: new AbortController(),
    inFlightTakeOver: null,
    gained: new Set(),
    lost: new Set(),
    flush: new Set(),
  };
}

function setRole(state: LockState, next: ChartLockRole): void {
  if (state.role === next) return;
  if (state.usesDefaultLocks) {
    const count = (localOwnerCounts.get(state.id) ?? 0) + (next === 'owner' ? 1 : -1);
    if (count > 0) localOwnerCounts.set(state.id, count);
    else localOwnerCounts.delete(state.id);
  }
  state.role = next;
}

function startHold(state: LockState): PromiseWithResolvers<void> {
  const hold = Promise.withResolvers<void>();
  state.activeHold = hold;
  setRole(state, 'owner');
  return hold;
}

/**
 * Handles a held lock ending: a steal (`AbortError`) makes this claim a viewer and fires
 * `onLost`. A request that fails before it is granted is left to whoever made it, so each
 * error is logged once.
 */
function watchHold(
  state: LockState,
  request: Promise<void>,
  getHold: () => PromiseWithResolvers<void> | null,
): void {
  void request.then(undefined, (error: unknown) => {
    const hold = getHold();
    if (!hold || state.activeHold !== hold) return;
    state.activeHold = null;
    if (state.released) return;
    if (isAbortError(error)) {
      setRole(state, 'viewer');
      for (const listener of [...state.lost]) listener();
      return;
    }
    console.error(`Chart lock error for ${state.id}.`, error);
  });
}

/** Queues a request that promotes this viewer and fires `onGained` when the lock frees. */
export function startWaiting(state: LockState): void {
  if (state.released || state.waitController) return;
  const controller = new AbortController();
  state.waitController = controller;
  let hold: PromiseWithResolvers<void> | null = null;
  const request = state.locks.request(state.name, { signal: controller.signal }, () => {
    if (state.waitController === controller) state.waitController = null;
    if (state.released || controller.signal.aborted) return;
    hold = startHold(state);
    for (const listener of [...state.gained]) listener();
    return hold.promise;
  });
  watchHold(state, request, () => hold);
  // Nobody awaits a waiting request, so its failure is reported here. Aborts are our own.
  void request.then(undefined, (error: unknown) => {
    if (hold || state.released || isAbortError(error)) return;
    if (state.waitController === controller) state.waitController = null;
    console.error(`Could not wait for the chart lock for ${state.id}.`, error);
  });
}

/**
 * Resolves true when the lock was free and is now held, false when another tab holds it.
 * @throws DOMException or Error, as the lock manager rejects, when the request fails.
 */
export function requestIfAvailable(state: LockState): Promise<boolean> {
  const settled = Promise.withResolvers<boolean>();
  let hold: PromiseWithResolvers<void> | null = null;
  const request = state.locks.request(state.name, { ifAvailable: true }, (lock) => {
    if (!lock) {
      settled.resolve(false);
      return;
    }
    hold = startHold(state);
    settled.resolve(true);
    return hold.promise;
  });
  watchHold(state, request, () => hold);
  void request.then(undefined, (error: unknown) => settled.reject(error));
  return settled.promise;
}

/** Runs this owner's flush listeners, then tells the taker it may steal. */
export async function runFlush(state: LockState): Promise<void> {
  const outcomes = await Promise.allSettled([...state.flush].map((fn) => fn()));
  for (const outcome of outcomes) {
    if (outcome.status === 'rejected')
      console.error(`Chart lock flush failed for ${state.id}.`, outcome.reason);
  }
  if (!state.released && state.channel)
    state.channel.postMessage({ type: 'flushed', id: state.id });
}

function stealLock(state: LockState): Promise<void> {
  const acquired = Promise.withResolvers<void>();
  let hold: PromiseWithResolvers<void> | null = null;
  const request = state.locks.request(state.name, { steal: true }, () => {
    if (!state.released) hold = startHold(state);
    acquired.resolve();
    return hold?.promise;
  });
  watchHold(state, request, () => hold);
  void request.then(undefined, (error: unknown) => acquired.reject(error));
  return acquired.promise;
}

/**
 * Asks the owner to flush, waits for `flushed` or 1 s, then steals the lock.
 * @throws DOMException or Error, as the lock manager rejects, when the steal fails; the
 * claim is then waiting again, so the owner closing still promotes it.
 */
export async function performTakeOver(state: LockState): Promise<void> {
  if (state.released || state.role === 'owner') return;
  state.waitController?.abort();
  state.waitController = null;
  if (state.channel) await waitForFlushed(state.channel, state.id, state.releaseController.signal);
  if (state.released || state.role !== 'viewer') return;
  try {
    await stealLock(state);
  } catch (error) {
    if (!state.released) startWaiting(state);
    throw error;
  }
}

/** Frees the held or waiting lock, drops every listener and closes an owned channel. */
export function releaseState(state: LockState, onMessage: (event: MessageEvent) => void): void {
  if (state.released) return;
  state.released = true;
  state.releaseController.abort();
  state.waitController?.abort();
  state.waitController = null;
  const hold = state.activeHold;
  state.activeHold = null;
  hold?.resolve();
  setRole(state, 'viewer');
  state.gained.clear();
  state.lost.clear();
  state.flush.clear();
  if (state.channel) {
    state.channel.removeEventListener('message', onMessage);
    if (state.ownsChannel) state.channel.close();
  }
}
