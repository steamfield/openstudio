/** Coordinates single-tab chart ownership over Web Locks and BroadcastChannel. */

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

/**
 * Claims ownership of chart `id` when available, or opens as a waiting viewer.
 * Without a lock manager, every claim owns the chart immediately.
 */
export async function claimChart(_id: string, _deps?: ChartLockDeps): Promise<ChartClaim> {
  throw new Error('not implemented: claimChart');
}

/** Reports whether another tab currently holds the edit lock for chart `id`. */
export async function isChartOwnedElsewhere(_id: string, _locks?: LockManager): Promise<boolean> {
  throw new Error('not implemented: isChartOwnedElsewhere');
}
