/** Opens the routed chart from the library store, and returns to the library with a notice. */

import { type Dispatch, useCallback, useEffect, useRef, useState } from 'react';
import { parseAppRoute } from '../app/routes';
import { type ChartSession, createChartSession, openChart } from '../charts/chart-session';
import { messageOf } from '../core/errors';
import type { ChartStore } from '../store/types';
import type { EditorAction } from './state/state';

const LIBRARY_NOTICE_EVENT = 'openstudio:library-notice';

/** Opens the library with a notice saved on its history entry. */
export function openLibrary(
  notice: { message: string; undoChartId?: string },
  replace = false,
): void {
  const onLibrary = parseAppRoute(location.hash).name === 'library';
  if (replace) location.replace('#/');
  else location.hash = '#/';
  history.replaceState(notice, '');
  // The library reads its notice when it mounts, and staying on its hash fires no
  // hashchange, so a notice for the library already showing asks App to mount it again.
  if (onLibrary) window.dispatchEvent(new Event(LIBRARY_NOTICE_EVENT));
}

/**
 * A count that changes each time {@link openLibrary} posts a notice to the library
 * already on screen. Key the library on it so it mounts again and shows the notice.
 */
export function useLibraryNoticeCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const remount = () => setCount((previous) => previous + 1);
    window.addEventListener(LIBRARY_NOTICE_EVENT, remount);
    return () => window.removeEventListener(LIBRARY_NOTICE_EVENT, remount);
  }, []);
  return count;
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
  unavailableReason: string | null,
  dispatch: Dispatch<EditorAction>,
): OpenChartHandle {
  const [session, setSession] = useState<ChartSession | null>(null);
  const opening = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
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
  }, [store, chartId, unavailableReason, dispatch]);
  useEffect(() => {
    void reload();
    return () => opening.current?.abort();
  }, [reload]);
  return { session, reload };
}
