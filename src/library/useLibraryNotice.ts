/** Delivers completed deletions to the library and saves Undo on its history entry. */

import { useCallback, useEffect, useState } from 'react';
import { parseAppRoute } from '../editor/routes';
import type { ChartMeta, ChartStore } from '../store/types';

interface LibraryNotice {
  message: string;
  undoChartId?: string;
}

const DELETION_COMPLETED = 'deletion-completed';
const deletionEvents = new EventTarget();
const pendingDeletions = new WeakMap<ChartStore, LibraryNotice>();

function readNotice(): LibraryNotice | null {
  const state: unknown = history.state;
  if (!state || typeof state !== 'object' || !('message' in state)) return null;
  if (typeof state.message !== 'string') return null;
  const undoChartId =
    'undoChartId' in state && typeof state.undoChartId === 'string' ? state.undoChartId : undefined;
  return { message: state.message, undoChartId };
}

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
) {
  const [notice, setNotice] = useState(() => {
    const previous = readNotice();
    return previous?.undoChartId ? null : previous;
  });
  const replaceNotice = useCallback((next: LibraryNotice | null) => {
    history.replaceState(next, '');
    setNotice(next);
  }, []);

  useEffect(() => {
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

    const previous = readNotice();
    if (validateHistory && previous?.undoChartId) {
      void store.list({ includeDeleted: true }).then(
        (charts) => {
          if (!validateHistory || !isLibrary()) return;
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
    };
  }, [store, refresh, replaceNotice, showProblem]);

  function clearUndo(id: string) {
    if (readNotice()?.undoChartId === id) replaceNotice(null);
  }

  return { notice, clearUndo };
}
