/** Runs library row actions and retains the latest deletion's Undo across reloads. */

import { ChartNotFoundError } from '@openstudio/library/errors';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useEffect, useRef, useState } from 'react';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { deleteChart, duplicateChart, restoreChart } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { downloadChartFile } from './library-download';
import { reportLibraryDeletion, useLibraryNotice } from './useLibraryNotice';
import { useLibraryRename } from './useLibraryRename';

/** Opens an existing chart at its default editor step. */
export function openLibraryChart(id: string) {
  location.hash = chartHash(id, DEFAULT_ROUTE);
}

/** Runs row actions and keeps their notices available to the library screen. */
export function useLibraryActions(store: ChartStore, refresh: () => void) {
  const { location: storeLocation } = useChartStore();
  const [problem, setProblem] = useState('');
  const { notice, clearUndo } = useLibraryNotice(store, refresh, setProblem);
  const [undoPending, setUndoPending] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function runAction(
    description: string,
    action: (isCurrent: () => boolean) => Promise<void>,
    showProblem: (message: string) => void = setProblem,
  ) {
    const hash = location.hash;
    const isCurrent = () => active.current && location.hash === hash;
    setProblem('');
    try {
      await action(isCurrent);
    } catch (cause) {
      console.error(description, cause);
      if (isCurrent()) showProblem(`${description} ${libraryFailureDetail(cause, storeLocation)}`);
    }
  }

  const renameDialog = useLibraryRename(store, refresh, runAction);

  function duplicate(id: string) {
    return runAction('Could not duplicate the chart.', async (isCurrent) => {
      const copy = await duplicateChart(store, id, Date.now(), storeLocation);
      if (isCurrent()) openLibraryChart(copy.id);
    });
  }

  function remove(meta: ChartMeta) {
    return runAction('Could not delete the chart.', async () => {
      await deleteChart(store, meta.id, Date.now(), storeLocation);
      reportLibraryDeletion(store, meta);
    });
  }

  async function restoreDeletion(id: string, isCurrent: () => boolean) {
    try {
      await restoreChart(store, id, storeLocation);
    } catch (cause) {
      if (isCurrent() && cause instanceof ChartNotFoundError) clearUndo(id);
      throw cause;
    }
    if (isCurrent()) {
      clearUndo(id);
      refresh();
    }
  }

  async function undo(id: string) {
    if (undoPending) return;
    setUndoPending(true);
    await runAction('Could not restore the chart.', (isCurrent) => restoreDeletion(id, isCurrent));
    if (active.current) setUndoPending(false);
  }

  function download(meta: ChartMeta) {
    return runAction('Could not download the chart.', async (isCurrent) => {
      const record = await store.get(meta.id);
      if (!record || record.meta.deletedAt !== undefined) throw new ChartNotFoundError(meta.id);
      if (isCurrent()) downloadChartFile(record);
    });
  }

  return {
    notice,
    problem,
    duplicate,
    remove,
    undo,
    undoPending,
    download,
    ...renameDialog,
  };
}
