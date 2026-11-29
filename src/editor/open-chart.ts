/** Opens the routed chart from the library store, and returns to the library with a notice. */

import { type Dispatch, useCallback, useEffect, useRef, useState } from 'react';
import { type ChartSession, createChartSession, openChart } from '../charts/chart-session';
import type { ChartStore } from '../store/types';
import { messageOf } from './errors';
import { parseAppRoute } from './routes';
import type { EditorAction } from './state';

/** Opens the library with a notice saved on its history entry. */
export function openLibrary(
  notice: { message: string; undoChartId?: string },
  replace = false,
): void {
  if (replace) location.replace('#/');
  else location.hash = '#/';
  history.replaceState(notice, '');
}

/** What {@link useOpenChart} returns. */
export interface OpenChartHandle {
  /** The open chart's session; null while the chart is opening. */
  session: ChartSession | null;
  /** Opens the chart again from the store with a fresh session. */
  reload(): Promise<void>;
}

/** Opens the routed chart and provides a fresh session when the author reloads it. */
export function useOpenChart(
  store: ChartStore,
  chartId: string,
  restoreDraft: boolean,
  unavailableReason: string | null,
  dispatch: Dispatch<EditorAction>,
): OpenChartHandle {
  const [session, setSession] = useState<ChartSession | null>(null);
  const opening = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (!restoreDraft) return;
    opening.current?.abort();
    const controller = new AbortController();
    opening.current = controller;
    const isCurrent = () => {
      const route = parseAppRoute(location.hash);
      return !controller.signal.aborted && route.name === 'chart' && route.id === chartId;
    };
    setSession(null);
    try {
      const opened = await openChart(store, chartId);
      if (!isCurrent()) return;
      if (opened.status !== 'ready') {
        const message =
          opened.status === 'missing' ? 'That chart is not in this browser.' : opened.reason;
        openLibrary({ message }, true);
        return;
      }
      dispatch({
        type: 'chartOpened',
        project: opened.project,
        revision: opened.revision,
        unavailableReason,
      });
      setSession(createChartSession(store, opened));
    } catch (error) {
      if (!isCurrent()) return;
      console.error('Could not open the chart.', error);
      openLibrary({ message: `This browser could not open the chart. ${messageOf(error)}` }, true);
    }
  }, [store, chartId, restoreDraft, unavailableReason, dispatch]);
  useEffect(() => {
    void reload();
    return () => opening.current?.abort();
  }, [reload]);
  return { session, reload };
}
