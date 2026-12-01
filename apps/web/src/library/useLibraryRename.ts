/** Submits chart renames and tracks the rename dialog's write status. */

import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { renameChart } from '../charts/library-actions';

type RunRename = (
  description: string,
  action: (isCurrent: () => boolean) => Promise<void>,
  showProblem: (message: string) => void,
) => Promise<void>;

/** Opens the rename dialog and keeps a failed submission available to retry. */
export function useLibraryRename(store: ChartStore, refresh: () => void, runRename: RunRename) {
  const { location } = useChartStore();
  const [renaming, setRenaming] = useState<ChartMeta | null>(null);
  const [renameStatus, setRenameStatus] = useState({ pending: false, error: '' });

  function showRename(meta: ChartMeta) {
    setRenameStatus({ pending: false, error: '' });
    setRenaming(meta);
  }

  function rename(title: string) {
    if (!renaming || renameStatus.pending) return;
    return runRename(
      'Could not rename the chart.',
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
