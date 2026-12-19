/** Opens the routed chart from the library store, and returns to the library with a notice. */

import type { StoreLocation } from '@openstudio/library/location';
import type { ChartStore } from '@openstudio/library/types';
import { type Dispatch, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { type AppNotice, showAppNotice } from '../app/notices';
import { parseAppRoute } from '../app/routes';
import { type ChartSession, createChartSession, openChart } from '../charts/chart-session';
import { attachOpened } from '../charts/geography';
import { libraryFailureDetail } from '../charts/library-failure';
import { storeWords } from '../charts/store-words';
import { takeOpeningSearch } from '../opendata/opening-search';
import { forgetWaitingPresses } from './commands/run-operation';
import type { EditorAction, EditorState } from './state/state';

/** Opens the library with a notice saved on its history entry. */
export function openLibrary(notice: AppNotice, replace = false): void {
  if (replace) location.replace('#/');
  else location.hash = '#/';
  showAppNotice(notice);
}

/** What {@link useOpenChart} returns. */
export interface OpenChartHandle {
  /** The open chart's session; null while the chart is opening. */
  session: ChartSession | null;
  initialProjectId?: string;
  /** Opens the chart again from the store with a fresh session. */
  reload(): Promise<void>;
}

/** Opens the routed chart and provides a fresh session when the author reloads it. */
export function useOpenChart(
  store: ChartStore,
  chartId: string,
  unavailableReason: string | null,
  dispatch: Dispatch<EditorAction>,
  storeLocation: StoreLocation,
  latestState: RefObject<EditorState>,
): OpenChartHandle {
  const [initialProjectId, setInitialProjectId] = useState<string>();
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
          opened.status === 'missing' ? storeWords(storeLocation).missing : opened.reason;
        openLibrary({ message }, true);
        return;
      }
      // A bundled map's boundaries load before the chart shows, so the canvas never draws the
      // saved placeholder; a load that ends after the author left this chart is dropped here.
      const project = await attachOpened(opened.project);
      if (!isCurrent()) return;
      dispatch({
        type: 'chartOpened',
        project,
        revision: opened.revision,
        unavailableReason,
        assistant: opened.assistant ?? null,
      });
      const search = takeOpeningSearch(chartId);
      if (search) {
        dispatch({ type: 'findDataRequested', request: search });
        dispatch({ type: 'assistantRequested', text: '', checks: [] });
      }
      setInitialProjectId(opened.projectId);
      setSession(
        createChartSession(
          store,
          opened,
          {
            now: Date.now,
            assistant: () => latestState.current.assistant,
            unavailableReason,
          },
          storeLocation,
        ),
      );
    } catch (error) {
      if (!isCurrent()) return;
      console.error('Could not open the chart.', error);
      openLibrary(
        { message: `The chart could not be opened. ${libraryFailureDetail(error, storeLocation)}` },
        true,
      );
    }
  }, [store, chartId, unavailableReason, dispatch, storeLocation, latestState]);
  useEffect(() => {
    void reload();
    return () => opening.current?.abort();
  }, [reload]);
  // Presses waiting for map boundaries on this chart end when the chart closes.
  useEffect(() => () => forgetWaitingPresses(chartId), [chartId]);
  return { session, reload, initialProjectId };
}
