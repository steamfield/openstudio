/** React hook that binds a chart's edit lock to editor access state and saves. */

import { type Dispatch, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { type ChartClaim, claimChart } from '../charts/chart-lock';
import type { ChartSession } from '../charts/chart-session';
import type { EditorAction } from './state';

/** How long a closing editor waits for its last save before it frees the lock. */
const RELEASE_WAIT_MS = 1_000;
const DROPPED_EDIT_MESSAGE = 'This edit was not saved because another tab took over the chart.';

/** Controls exposed by {@link useChartLock} to the editor UI. */
export interface ChartLockHandle {
  /** Flushes the owning tab if possible, steals the chart lock, and becomes owner. */
  takeOver(): Promise<void>;
}

/** Optional editor callbacks coordinated with chart lock transitions. */
export interface ChartLockOptions {
  /** Saves pending local edits before another tab steals ownership. */
  flush?: () => Promise<boolean>;
  /** Re-opens the chart from storage after gaining ownership. */
  reload?: () => Promise<void>;
  /** Stops the pending autosave when ownership is lost and reports whether edits were left unsaved. */
  stopAutosave?: () => boolean;
  /** The save still being written, if any, which must land before the lock is freed. */
  pendingWrite?: () => Promise<unknown> | null;
}

/**
 * Frees the lock once `pending` settles, or after 1 s, so a tab promoted next reads the
 * last save instead of the version before it. The save reports its own outcome.
 */
function releaseAfter(claim: ChartClaim, pending: Promise<unknown> | null): void {
  if (!pending) {
    claim.release();
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, RELEASE_WAIT_MS);
  });
  const settled = pending.then(
    () => undefined,
    () => undefined,
  );
  void Promise.race([settled, timeout]).then(() => {
    clearTimeout(timer);
    claim.release();
  });
}

/**
 * Claims the Web Lock for `chartId`, dispatches lock loss and gain actions,
 * and flushes pending edits before another tab steals ownership.
 */
export function useChartLock(
  chartId: string,
  session: ChartSession | null,
  dispatch: Dispatch<EditorAction>,
  options?: ChartLockOptions,
): ChartLockHandle {
  const claimRef = useRef<ChartClaim | null>(null);
  const sessionRef = useRef(session);
  const flushRef = useRef(options?.flush);
  const reloadRef = useRef(options?.reload);
  const stopAutosaveRef = useRef(options?.stopAutosave);
  const pendingWriteRef = useRef(options?.pendingWrite);

  useLayoutEffect(() => {
    sessionRef.current = session;
    flushRef.current = options?.flush;
    reloadRef.current = options?.reload;
    stopAutosaveRef.current = options?.stopAutosave;
    pendingWriteRef.current = options?.pendingWrite;
  }, [session, options?.flush, options?.reload, options?.stopAutosave, options?.pendingWrite]);

  useEffect(() => {
    let active = true;
    let activeClaim: ChartClaim | null = null;
    const isCurrentOwner = () => active && activeClaim?.role === 'owner';

    const promoteFromStorage = async () => {
      try {
        await reloadRef.current?.();
      } catch (error) {
        console.error(`Could not reload chart ${chartId} after gaining ownership.`, error);
      }
      if (isCurrentOwner()) dispatch({ type: 'chartLockGained' });
    };

    void claimChart(chartId)
      .then((claim) => {
        if (!active) {
          claim.release();
          return;
        }
        activeClaim = claim;
        claimRef.current = claim;
        claim.onFlushRequest(async () => {
          if (!sessionRef.current) return;
          await flushRef.current?.();
        });
        claim.onLost(() => {
          if (!active) return;
          const dropped = stopAutosaveRef.current?.() ?? false;
          dispatch({ type: 'chartLockLost' });
          if (dropped)
            dispatch({ type: 'saveFailed', kind: 'failed', message: DROPPED_EDIT_MESSAGE });
        });
        claim.onGained(() => {
          if (!active) return;
          void promoteFromStorage();
        });
        dispatch({ type: claim.role === 'owner' ? 'chartLockGained' : 'chartLockLost' });
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error(`Could not claim chart lock for ${chartId}.`, error);
      });

    return () => {
      active = false;
      if (claimRef.current === activeClaim) claimRef.current = null;
      // The autosave cleanup, declared before this hook, has already started the last save.
      if (activeClaim) releaseAfter(activeClaim, pendingWriteRef.current?.() ?? null);
    };
  }, [chartId, dispatch]);

  const takeOver = useCallback(async () => {
    const claim = claimRef.current;
    if (!claim) return;
    await claim.takeOver();
    if (claimRef.current !== claim || claim.role !== 'owner') return;
    await reloadRef.current?.();
    if (claimRef.current === claim && claim.role === 'owner') {
      dispatch({ type: 'chartLockGained' });
    }
  }, [dispatch]);

  return { takeOver };
}
