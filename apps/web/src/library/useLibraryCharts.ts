/** Loads metadata and refreshes the list after library actions or edits in another tab. */

import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onLibraryChange, onStoreReconnect } from '../charts/library-events';

/** Reads the library list and exposes whether the load failed and a refresh action to the screen. */
export function useLibraryCharts(store: ChartStore) {
  const [charts, setCharts] = useState<ChartMeta[] | null>(null);
  const [loadFailed, setLoadFailed] = useState<{ cause: unknown } | null>(null);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    void store.list().then(
      (metas) => {
        if (current.signal.aborted) return;
        setCharts(metas);
        setLoadFailed(null);
      },
      (cause: unknown) => {
        if (current.signal.aborted) return;
        console.error('Could not load the chart library.', cause);
        setLoadFailed({ cause });
      },
    );
  }, [store]);
  useEffect(() => {
    refresh();
    const stopListening = onLibraryChange(() => {
      refresh();
    });
    const stopReconnect = onStoreReconnect(refresh);
    return () => {
      stopReconnect();
      stopListening();
      request.current?.abort();
    };
  }, [refresh]);
  return { charts, loadFailed, refresh };
}
