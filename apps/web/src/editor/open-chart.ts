/** Opens the routed chart from the library store, and returns to the library with a notice. */

import { needsGeography } from '@openstudio/core/geography/reference';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartStore } from '@openstudio/library/types';
import { type Dispatch, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { type AppNotice, showAppNotice } from '../app/notices';
import { parseAppRoute } from '../app/routes';
import { type ChartSession, createChartSession, openChart } from '../charts/chart-session';
import {
  attachOpened,
  ensureGeography,
  loadStillApplies,
  onBoundaryRetry,
} from '../charts/geography';
import { libraryFailureDetail } from '../charts/library-failure';
import { storeWords } from '../charts/store-words';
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
  useBoundaryRetry(chartId, latestState, reload);
  return { session, reload };
}

/** The id of the chart the route opens now, or null off a chart route. */
function routedChartId(): string | null {
  const route = parseAppRoute(location.hash);
  return route.name === 'chart' ? route.id : null;
}

/**
 * Answers the canvas's Try again: loads the set the open map waits for and, once it loads, opens
 * the chart again from the store so it attaches like any open. The answer is dropped when the
 * author has moved to another chart or the chart stopped naming that set while it loaded, and
 * waits for the next Try again while an edit is still unsaved, since reopening reads the store.
 */
function useBoundaryRetry(
  chartId: string,
  latestState: RefObject<EditorState>,
  reload: () => Promise<void>,
): void {
  useEffect(
    () =>
      onBoundaryRetry(() => {
        const id = needsGeography(latestState.current.history.present);
        if (!id) return;
        ensureGeography(id).then(
          () => {
            const open = {
              chartId: routedChartId(),
              project: latestState.current.history.present,
            };
            if (!loadStillApplies({ chartId, id }, open)) return;
            if (latestState.current.unsavedSince === null) void reload();
          },
          (error: unknown) => console.warn(`Could not load the ${id} boundaries again.`, error),
        );
      }),
    [chartId, latestState, reload],
  );
}
