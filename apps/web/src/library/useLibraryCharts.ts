/** Loads metadata and refreshes the list after library actions or edits in another tab. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onLibraryChange, onProjectsChanged, onStoreReconnect } from '../charts/library-events';

/** Reads the library list and exposes whether the load failed and a refresh action to the screen. */
export function useLibraryCharts(store: ChartStore) {
  const [charts, setCharts] = useState<ChartMeta[] | null>(null);
  const [projects, setProjects] = useState<LibraryProject[]>([]);
  const [refreshing, setRefreshing] = useState(true);
  const [projectFailed, setProjectFailed] = useState(false);
  const [loadFailed, setLoadFailed] = useState<{ cause: unknown } | null>(null);
  const [indexing, setIndexing] = useState<{ done: number; total: number } | null>(null);
  const [indexFailed, setIndexFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    setRefreshing(true);
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    void Promise.all([
      store.list({ includeDeleted: true }),
      store.projects.list().catch((error: unknown) => {
        if (!current.signal.aborted) console.error('Could not load library projects.', error);
        return null;
      }),
    ]).then(
      ([metas, groups]) => {
        if (current.signal.aborted) return;
        setRefreshing(false);
        setProjectFailed(groups === null);
        if (groups) setProjects(groups);
        setCharts(metas);
        setLoadFailed(null);
      },
      (cause: unknown) => {
        if (current.signal.aborted) return;
        setRefreshing(false);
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
    const stopProjects = onProjectsChanged(refresh);
    const stopReconnect = onStoreReconnect(refresh);
    return () => {
      stopProjects();
      stopReconnect();
      stopListening();
      request.current?.abort();
    };
  }, [refresh]);
  useEffect(() => {
    if (!store.backfillSearch) return;
    const current = new AbortController();
    let hadWork = false;
    void store
      .backfillSearch((done, total) => {
        if (current.signal.aborted || !total) return;
        hadWork = true;
        setIndexing({ done, total });
      }, current.signal)
      .then(
        () => {
          if (current.signal.aborted) return;
          setIndexing(null);
          if (hadWork) refresh();
        },
        (error: unknown) => {
          if (current.signal.aborted) return;
          console.error('Could not finish indexing older charts.', error);
          setIndexing(null);
          setIndexFailed(true);
        },
      );
    return () => current.abort();
  }, [store, refresh]);
  return {
    charts,
    projects,
    projectFailed,
    loadFailed,
    refresh,
    refreshing,
    indexing,
    indexFailed,
  };
}
