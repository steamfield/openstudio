/** Delivers completed deletions to the library and saves Undo on its history entry. */

import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { useCallback, useEffect, useState } from 'react';
import {
  type AppNotice,
  claimAppNotice,
  dismissAppNotice,
  readAppNotice,
  subscribeAppNotices,
  withRecovery,
  writeAppNotice,
} from '../app/notices';
import { parseAppRoute } from '../app/routes';

const DELETION_COMPLETED = 'deletion-completed';
const deletionEvents = new EventTarget();
const pendingDeletions = new WeakMap<ChartStore, AppNotice>();

function isLibrary() {
  return parseAppRoute(location.hash).name === 'library';
}

/** Queues Undo for the current library visit or the next visit if the author has left. */
export function reportLibraryDeletion(store: ChartStore, meta: ChartMeta) {
  pendingDeletions.set(store, { message: `Deleted ${meta.title}.`, undoChartId: meta.id });
  deletionEvents.dispatchEvent(new Event(DELETION_COMPLETED));
}

/** Returns the current notice and checks that a deletion saved in history can still be undone. */
export function useLibraryNotice(
  store: ChartStore,
  refresh: () => void,
  showProblem: (message: string) => void,
  visit = location.hash,
) {
  const [notice, setNotice] = useState(() => {
    const previous = claimAppNotice();
    return withRecovery(previous?.undoChartId ? null : previous);
  });
  const replaceNotice = useCallback((next: AppNotice | null) => {
    writeAppNotice(next);
    setNotice(withRecovery(next));
  }, []);

  useEffect(() => {
    const entry = readAppNotice();
    if (!entry?.undoChartId) setNotice(withRecovery(entry));
    let validateHistory = true;
    function receiveDeletion() {
      const deletion = pendingDeletions.get(store);
      if (!deletion || !isLibrary()) return;
      pendingDeletions.delete(store);
      validateHistory = false;
      replaceNotice(deletion);
      refresh();
    }
    deletionEvents.addEventListener(DELETION_COMPLETED, receiveDeletion);
    receiveDeletion();
    const unsubscribeNotices = subscribeAppNotices(() => {
      if (!isLibrary()) return;
      validateHistory = false;
      setNotice(withRecovery(claimAppNotice()));
    });

    const previous = readAppNotice();
    if (validateHistory && previous?.undoChartId) {
      void store.list({ includeDeleted: true }).then(
        (charts) => {
          if (!validateHistory || !isLibrary() || location.hash !== visit) return;
          const stillDeleted = charts.some(
            ({ id, deletedAt }) => id === previous.undoChartId && deletedAt !== undefined,
          );
          replaceNotice(stillDeleted ? previous : null);
        },
        (cause: unknown) => {
          console.error('Could not check the deleted chart.', cause);
          if (validateHistory && isLibrary()) {
            showProblem('Could not check the deleted chart. Reload the library to try again.');
          }
        },
      );
    }
    return () => {
      validateHistory = false;
      deletionEvents.removeEventListener(DELETION_COMPLETED, receiveDeletion);
      unsubscribeNotices();
    };
  }, [store, refresh, replaceNotice, showProblem, visit]);

  function clearUndo(id: string) {
    if (readAppNotice()?.undoChartId === id) replaceNotice(null);
  }

  function dismissNotice() {
    dismissAppNotice();
    setNotice(null);
  }

  return { notice, clearUndo, dismissNotice };
}
