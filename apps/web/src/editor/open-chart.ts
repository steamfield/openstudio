/** Opens the routed chart from the library store, and returns to the library with a notice. */

import { isPendingData } from '@openstudio/core/pending-data';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartStore } from '@openstudio/library/types';
import { type Dispatch, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useAccountsApi } from '../accounts/use-account';
import { type AppNotice, showAppNotice } from '../app/notices';
import { formatAppRoute, parseAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { localOwnerCounts } from '../charts/chart-lock-state';
import { type ChartSession, createChartSession, openChart } from '../charts/chart-session';
import { attachOpened } from '../charts/geography';
import { libraryFailureDetail } from '../charts/library-failure';
import { storeWords } from '../charts/store-words';
import { useDraftDestination } from '../opendata/DatasetChoice';
import {
  ALREADY_FILLED,
  ANOTHER_MEMBER,
  SESSION_CHANGED,
  takeOpeningSearch,
} from '../opendata/opening-search';
import { forgetPendingRequest } from '../opendata/pending-request';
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

/** The editor claims its lock in parallel with reading the chart. Wait for that request first. */
async function ownsDraft(id: string) {
  if (!navigator.locks) return true;
  if (!localOwnerCounts.has(id)) await navigator.locks.query();
  return localOwnerCounts.has(id);
}

interface DraftAccess {
  waiting: boolean;
  foreign: boolean;
  changed: boolean;
  owns: boolean;
}

function draftRefusal({ waiting, foreign, changed, owns }: DraftAccess) {
  if (!waiting) return ALREADY_FILLED;
  if (foreign) return ANOTHER_MEMBER;
  if (changed) return SESSION_CHANGED;
  if (!owns) return 'This chart is open in another tab. Take over to edit here.';
}

function applyChoice(id: string, access: DraftAccess, dispatch: Dispatch<EditorAction>) {
  const choice = takeOpeningSearch(id);
  if (!choice && !access.foreign && !access.changed) return;
  const message = choice && 'message' in choice ? choice.message : draftRefusal(access);
  if (message) {
    forgetPendingRequest(id);
    dispatch({ type: 'noticeShown', tone: 'warning', message });
    return;
  }
  if (!choice || 'message' in choice) return;
  if ('paste' in choice) {
    dispatch({ type: 'dialogOpened', dialog: 'import', importDraft: choice.paste });
    return;
  }
  dispatch({ type: 'findDataRequested', request: choice });
  dispatch({ type: 'assistantRequested', text: '', checks: [] });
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
  const { pendingOwner } = useChartStore();
  const accounts = useAccountsApi();
  const [foreign, setForeign] = useState(false);
  const [initialProjectId, setInitialProjectId] = useState<string>();
  const [session, setSession] = useState<ChartSession | null>(null);
  const state = latestState.current;
  const waiting = session && !state.findDataRequest && isPendingData(state.history.present);
  const editable =
    !foreign && state.access === 'owner' && !state.signedOut && pendingOwner?.current();
  useDraftDestination(
    !waiting ? undefined : editable ? formatAppRoute({ name: 'new', view: 'find', chartId }) : null,
  );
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
        if (takeOpeningSearch(chartId)) forgetPendingRequest(chartId);
        const message =
          opened.status === 'missing' ? storeWords(storeLocation).missing : opened.reason;
        openLibrary({ message }, true);
        return;
      }
      // A bundled map's boundaries load before the chart shows, so the canvas never draws the
      // saved placeholder; a load that ends after the author left this chart is dropped here.
      const project = await attachOpened(opened.project);
      if (!isCurrent()) return;
      const waiting = isPendingData(project);
      const creator = waiting && accounts ? (await store.getMeta(chartId))?.createdBy : undefined;
      const foreign = !!(creator && accounts && (await accounts.me()).id !== creator.id);
      const owns = !waiting || (await ownsDraft(chartId));
      if (!isCurrent()) return;
      setForeign(foreign);
      dispatch({
        type: 'chartOpened',
        project,
        revision: opened.revision,
        unavailableReason,
        assistant: opened.assistant ?? null,
      });
      applyChoice(
        chartId,
        {
          waiting,
          foreign,
          changed: waiting && pendingOwner !== null && !pendingOwner.current(),
          owns: owns && latestState.current.access === 'owner',
        },
        dispatch,
      );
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
      if (takeOpeningSearch(chartId)) forgetPendingRequest(chartId);
      console.error('Could not open the chart.', {
        errorClass: error instanceof Error ? error.name : typeof error,
      });
      openLibrary(
        { message: `The chart could not be opened. ${libraryFailureDetail(error, storeLocation)}` },
        true,
      );
    }
  }, [
    accounts,
    pendingOwner,
    store,
    chartId,
    unavailableReason,
    dispatch,
    storeLocation,
    latestState,
  ]);
  useEffect(() => {
    void reload();
    return () => opening.current?.abort();
  }, [reload]);
  // Presses waiting for map boundaries on this chart end when the chart closes.
  useEffect(() => () => forgetWaitingPresses(chartId), [chartId]);
  return { session, reload, initialProjectId };
}
