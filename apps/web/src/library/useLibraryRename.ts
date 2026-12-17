/** Loads a chart's written title into the title dialog, submits edits and tracks the write. */

import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { readChartTitle, renameChart } from '../charts/library-actions';

type RunRename = (
  description: string,
  action: (isCurrent: () => boolean) => Promise<void>,
  showProblem?: (message: string) => void,
) => Promise<void>;

/** The chart whose title dialog is open, with the title text as the author wrote it. */
interface TitleEdit {
  id: string;
  title: string;
}

/**
 * Opens the title dialog on the chart's written title, which is blank for an untitled chart, and
 * keeps a failed submission available to retry.
 */
export function useLibraryRename(store: ChartStore, refresh: () => void, runRename: RunRename) {
  const { location } = useChartStore();
  const [renaming, setRenaming] = useState<TitleEdit | null>(null);
  const [renameStatus, setRenameStatus] = useState({ pending: false, error: '' });

  function showRename(meta: ChartMeta) {
    return runRename('Could not read the chart title.', async (isCurrent) => {
      const title = await readChartTitle(store, meta.id);
      if (!isCurrent()) return;
      setRenameStatus({ pending: false, error: '' });
      setRenaming({ id: meta.id, title });
    });
  }

  function rename(title: string) {
    if (!renaming || renameStatus.pending) return;
    return runRename(
      'Could not save the chart title.',
      async (isCurrent) => {
        setRenameStatus({ pending: true, error: '' });
        await renameChart(store, renaming.id, title, Date.now(), location);
        if (!isCurrent()) return;
        setRenaming(null);
        refresh();
      },
      (error) => setRenameStatus({ pending: false, error }),
    );
  }

  return { renaming, renameStatus, showRename, rename, closeRename: () => setRenaming(null) };
}
