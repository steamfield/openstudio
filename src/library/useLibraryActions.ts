/** Runs library row actions and retains the latest deletion's Undo across reloads. */

import { useEffect, useRef, useState } from 'react';
import { deleteChart, duplicateChart, renameChart, restoreChart } from '../charts/library-actions';
import { chartHash, DEFAULT_ROUTE } from '../editor/routes';
import { ChartNotFoundError } from '../store/errors';
import type { ChartMeta, ChartStore } from '../store/types';
import { downloadChartFile } from './library-download';
import { reportLibraryDeletion, useLibraryNotice } from './useLibraryNotice';

/** Opens an existing chart at its default editor step. */
export function openLibraryChart(id: string) {
  location.hash = chartHash(id, DEFAULT_ROUTE);
}

/** Runs row writes and downloads, and tracks their notices and rename state. */
export function useLibraryActions(store: ChartStore, refresh: () => void) {
  const [problem, setProblem] = useState('');
  const { notice, clearUndo } = useLibraryNotice(store, refresh, setProblem);
  const [renaming, setRenaming] = useState<ChartMeta | null>(null);
  const [renameStatus, setRenameStatus] = useState({ pending: false, error: '' });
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
      const detail = cause instanceof Error ? cause.message : String(cause);
      if (isCurrent()) showProblem(`${description} ${detail}`);
    }
  }

  function duplicate(id: string) {
    return runAction('Could not duplicate the chart.', async (isCurrent) => {
      const copy = await duplicateChart(store, id, Date.now());
      if (isCurrent()) openLibraryChart(copy.id);
    });
  }

  function remove(meta: ChartMeta) {
    return runAction('Could not delete the chart.', async () => {
      await deleteChart(store, meta.id, Date.now());
      reportLibraryDeletion(store, meta);
    });
  }

  async function restoreDeletion(id: string, isCurrent: () => boolean) {
    try {
      await restoreChart(store, id);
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

  function showRename(meta: ChartMeta) {
    setRenameStatus({ pending: false, error: '' });
    setRenaming(meta);
  }

  function rename(title: string) {
    if (!renaming || renameStatus.pending) return;
    return runAction(
      'Could not rename the chart.',
      async (isCurrent) => {
        setRenameStatus({ pending: true, error: '' });
        await renameChart(store, renaming.id, title, Date.now());
        if (!isCurrent()) return;
        setRenaming(null);
        refresh();
      },
      (error) => setRenameStatus({ pending: false, error }),
    );
  }

  return {
    notice,
    problem,
    renaming,
    renameStatus,
    duplicate,
    remove,
    undo,
    undoPending,
    download,
    showRename,
    rename,
    closeRename: () => setRenaming(null),
  };
}
