/** Loads metadata and refreshes the list after a library action. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChartMeta, ChartStore } from '../store/types';

/** Reads the library list and exposes the load failure and a refresh action to the screen. */
export function useLibraryListing(store: ChartStore) {
  const [charts, setCharts] = useState<ChartMeta[] | null>(null);
  const [failure, setFailure] = useState<{ cause: unknown } | null>(null);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    void store.list().then(
      (metas) => {
        if (current.signal.aborted) return;
        setCharts(metas);
        setFailure(null);
      },
      (cause: unknown) => {
        if (!current.signal.aborted) setFailure({ cause });
      },
    );
  }, [store]);
  useEffect(() => {
    refresh();
    return () => request.current?.abort();
  }, [refresh]);
  return { charts, failure, refresh };
}

/**
 * Reads the chart metadata available in the active library.
 * @throws StoreUnavailableError when the store cannot load the library.
 */
export function useLibraryCharts(store: ChartStore): ChartMeta[] {
  const { charts, failure } = useLibraryListing(store);
  if (failure) throw failure.cause;
  return charts ?? [];
}
