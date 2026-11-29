/** Loads metadata and refreshes the list after library actions or edits in another tab. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { onLibraryChange } from '../charts/library-events';
import type { ChartMeta, ChartStore } from '../store/types';

/** Reads the library list and exposes the load failure and a refresh action to the screen. */
export function useLibraryCharts(store: ChartStore) {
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
    const stopListening = onLibraryChange(() => {
      refresh();
    });
    return () => {
      stopListening();
      request.current?.abort();
    };
  }, [refresh]);
  return { charts, failure, refresh };
}
