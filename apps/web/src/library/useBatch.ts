/** Runs one confirmed selection at a time. The notice outlives a change of place. */
import type { ChartMeta } from '@openstudio/library/types';
import { useRef, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { actOnCharts, type BatchAction, type BatchResult } from '../charts/bulk-actions';
import { libraryFailureDetail } from '../charts/library-failure';

/** Holds a single retryable Undo and a fixed set of confirmed permanent deletions. */
export function useBatch(clearPreviousUndo: () => void) {
  const { store, location } = useChartStore();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, show] = useState<BatchResult>();
  function setNotice(result?: BatchResult) {
    if (result) clearPreviousUndo();
    show(result);
  }
  const [confirmation, setConfirmation] = useState<readonly ChartMeta[]>();
  async function run(work: () => Promise<BatchResult>, retry?: BatchResult['undo']) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      setNotice(await work());
    } catch (error) {
      console.error('Could not finish the library action.', error);
      setNotice({ message: libraryFailureDetail(error, location), failed: [], undo: retry });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function act(charts: readonly ChartMeta[], action: BatchAction) {
    if (!charts.length) return;
    return run(() => actOnCharts(store, location, charts, action));
  }
  const undo = notice?.undo;
  return {
    pending,
    notice,
    setNotice,
    show,
    confirmation,
    setConfirmation,
    act,
    undo: undo ? () => void run(undo, undo) : undefined,
  };
}
