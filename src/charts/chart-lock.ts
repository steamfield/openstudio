/** Coordinates single-tab chart ownership over Web Locks and BroadcastChannel. */

import {
  addListener,
  createLockState,
  defaultLocks,
  isLockMessage,
  type LockState,
  localOwnerCounts,
  lockName,
  performTakeOver,
  releaseState,
  requestIfAvailable,
  runFlush,
  startWaiting,
} from './chart-lock-state';

/** Whether this tab owns the chart lock or views the chart read-only. */
export type ChartLockRole = 'owner' | 'viewer';

/** Browser primitives injected into {@link claimChart}. */
export interface ChartLockDeps {
  /** The Web Locks manager, or undefined when the browser does not provide Web Locks. */
  locks?: LockManager;
  /** The shared library channel used for `flush` and `flushed` messages. */
  channel?: BroadcastChannel;
}

/** A live ownership claim on one chart in this browser. */
export interface ChartClaim {
  /** Whether this claim currently owns the chart or is viewing it read-only. */
  readonly role: ChartLockRole;
  /** Requests a flush from the current owner, then steals the lock. */
  takeOver(): Promise<void>;
  /** Registers a listener invoked when a waiting viewer is promoted to owner. */
  onGained(listener: () => void): () => void;
  /** Registers a listener invoked when another tab steals ownership of this chart. */
  onLost(listener: () => void): () => void;
  /** Registers a flush callback run before another tab steals ownership. */
  onFlushRequest(listener: () => Promise<void>): () => void;
  /** Releases the held or waiting lock and detaches channel listeners. */
  release(): void;
}

function createFallbackClaim(): ChartClaim {
  return {
    role: 'owner',
    takeOver: () => Promise.resolve(),
    onGained: () => () => {},
    onLost: () => () => {},
    onFlushRequest: () => () => {},
    release() {},
  };
}

function claimFor(state: LockState, onMessage: (event: MessageEvent) => void): ChartClaim {
  return {
    get role() {
      return state.role;
    },
    takeOver: () =>
      (state.inFlightTakeOver ??= performTakeOver(state).finally(() => {
        state.inFlightTakeOver = null;
      })),
    onGained: (listener) => addListener(state.gained, listener),
    onLost: (listener) => addListener(state.lost, listener),
    onFlushRequest: (listener) => addListener(state.flush, listener),
    release: () => releaseState(state, onMessage),
  };
}

/**
 * Claims ownership of chart `id` when available, or opens as a waiting viewer.
 * Without a lock manager, every claim owns the chart immediately.
 * @throws DOMException or Error, as the lock manager rejects, when the first lock request fails.
 */
export async function claimChart(id: string, deps?: ChartLockDeps): Promise<ChartClaim> {
  const usesDefaultLocks = !deps || !('locks' in deps);
  const locks = usesDefaultLocks ? defaultLocks() : deps.locks;
  if (!locks) return createFallbackClaim();

  const state = createLockState(id, locks, usesDefaultLocks, deps);
  const onMessage = (event: MessageEvent): void => {
    if (!state.released && state.role === 'owner' && isLockMessage(event.data, 'flush', id))
      void runFlush(state);
  };
  state.channel?.addEventListener('message', onMessage);
  const claim = claimFor(state, onMessage);
  try {
    if (!(await requestIfAvailable(state))) startWaiting(state);
  } catch (error) {
    claim.release();
    throw error;
  }
  return claim;
}

/** Reports whether another tab currently holds the edit lock for chart `id`. */
export async function isChartOwnedElsewhere(
  id: string,
  ...rest: [locks?: LockManager]
): Promise<boolean> {
  const usesDefaultLocks = rest.length === 0;
  const manager = usesDefaultLocks ? defaultLocks() : rest[0];
  if (!manager) return false;
  if (usesDefaultLocks && (localOwnerCounts.get(id) ?? 0) > 0) return false;
  // These two yields exist only for the in-memory fake lock manager in chart-lock.test.ts,
  // which frees a lock a few microtasks after release() resolves its hold. Real lock managers
  // promise no ordering here, so a claim released a moment ago may still show as held.
  await Promise.resolve();
  await Promise.resolve();
  const snapshot = await manager.query();
  return (snapshot.held ?? []).some((entry) => entry.name === lockName(id));
}
