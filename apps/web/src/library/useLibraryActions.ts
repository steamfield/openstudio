/** Runs library row actions and retains the latest deletion's Undo across reloads. */

import { ChartNotFoundError } from '@openstudio/library/errors';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useEffect, useRef, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import {
  ChartFilingError,
  deleteChart,
  duplicateChart,
  restoreChart,
} from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import { downloadChartFile } from './library-download';
import { libraryChartHash } from './library-list';
import { reportLibraryDeletion, useLibraryNotice } from './useLibraryNotice';
import { useLibraryRename } from './useLibraryRename';

/** The chart's editor address on this page, without the page's query string or its secrets. */
function chartLink(meta: ChartMeta): string {
  return `${location.origin}${location.pathname}${libraryChartHash(meta)}`;
}

/** Opens an existing chart at its default editor step, or on Data while it waits for data. */
export function openLibraryChart(chart: Pick<ChartMeta, 'id' | 'pendingData'>) {
  location.hash = libraryChartHash(chart);
}

/** Runs row actions and keeps their notices available to the library screen. */
export function useLibraryActions(store: ChartStore, refresh: () => void) {
  const { location: storeLocation } = useChartStore();
  const [problem, setProblem] = useState('');
  const [copiedLink, setCopiedLink] = useState('');
  const { notice, clearUndo, dismissNotice } = useLibraryNotice(store, refresh, setProblem);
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
    setCopiedLink('');
    try {
      await action(isCurrent);
    } catch (cause) {
      console.error(description, cause);
      if (isCurrent())
        showProblem(
          cause instanceof ChartFilingError
            ? cause.message
            : `${description} ${libraryFailureDetail(cause, storeLocation)}`,
        );
    }
  }

  const renameDialog = useLibraryRename(store, refresh, runAction);

  function duplicate(id: string) {
    return runAction('Could not duplicate the chart.', async (isCurrent) => {
      const copy = await duplicateChart(store, id, Date.now(), storeLocation);
      if (isCurrent()) openLibraryChart(copy);
    });
  }

  function copyLink(meta: ChartMeta, name: string) {
    return runAction('Could not copy the link.', async (isCurrent) => {
      await navigator.clipboard.writeText(chartLink(meta));
      if (isCurrent()) setCopiedLink(`Copied the link to ${name}.`);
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
    clearUndo,
    dismissNotice,
    problem,
    copiedLink,
    copyLink,
    duplicate,
    remove,
    undo,
    undoPending,
    download,
    ...renameDialog,
  };
}
