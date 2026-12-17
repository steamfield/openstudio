/** The find-data request's life in the editor: the opening handoff, tab storage and reopening. */

import { isPendingData } from '@openstudio/core/pending-data';
import { type Dispatch, useEffect, useMemo, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import type { ChartSession } from '../charts/chart-session';
import {
  forgetPendingRequest,
  forgetPendingSearches,
  keepPendingRequest,
  type PendingScope,
  readPendingRequest,
} from '../opendata/pending-request';
import { FIND_DATA_STATE_KEY, type FindDataRequest, isFindDataRequest } from '../opendata/request';
import type { EditorAction, EditorState } from './state/state';

/**
 * This chart's tab-storage scope, known before the editor renders. Null when the owner could not
 * be verified, or when the library's session is no longer the one the owner was worked out for.
 */
function usePendingScope(chartId: string): { scope: PendingScope | null; replaced: boolean } {
  const { pendingOwner } = useChartStore();
  const scope = useMemo(
    () =>
      pendingOwner && {
        chartId,
        library: pendingOwner.library,
        owner: pendingOwner.owner,
      },
    [chartId, pendingOwner],
  );
  // Read on each render: a served store's token changes when its session is replaced.
  const replaced = pendingOwner !== null && !pendingOwner.current();
  return { scope: replaced ? null : scope, replaced };
}

/**
 * Consumes the opening request once, keeping other navigation state intact, and mirrors the
 * chart's pending request into this tab's storage. The new-chart screen stores the opening
 * request as it creates the chart (`keepOpeningSearch`), so leaving at once still keeps it. The
 * stored copy goes once the open chart's request is answered (an import, a paste or an accepted
 * data plan), once the chart is no longer a waiting table, or when the editor is signed out. A
 * search is never kept or offered under a session other than the one the page opened with.
 */
export function useFindDataRequest(
  session: ChartSession | null,
  dispatch: Dispatch<EditorAction>,
  chartId: string,
  state: Pick<EditorState, 'findDataRequest' | 'history' | 'signedOut'>,
): PendingOffer {
  const { findDataRequest: request, signedOut } = state;
  const pending = session !== null && isPendingData(state.history.present);
  const { scope, replaced } = usePendingScope(chartId);

  useEffect(() => {
    if (!session || !history.state?.[FIND_DATA_STATE_KEY]) return;
    const { [FIND_DATA_STATE_KEY]: opening, ...rest } = history.state;
    history.replaceState(rest, '');
    if (!isFindDataRequest(opening)) return;
    dispatch({ type: 'findDataRequested', request: opening });
    dispatch({ type: 'assistantRequested', text: '', checks: [] });
  }, [session, dispatch]);

  useEffect(() => {
    if (!session) return;
    if (signedOut || replaced) forgetPendingSearches();
    else if (!pending) forgetPendingRequest(chartId);
    else if (scope && request) keepPendingRequest(scope, request);
  }, [session, chartId, scope, request, pending, signedOut, replaced]);

  // Read while rendering, so the Data step shows the offer or the fresh search at once.
  const [discards, setDiscards] = useState(0);
  const offerable = pending && !signedOut && !request;
  const saved = useMemo(
    () => (offerable && scope ? { discards, read: readPendingRequest(scope) } : null),
    [offerable, scope, discards],
  );
  if (!saved || saved.read.kind !== 'found') return null;
  const found = saved.read.request;
  return {
    request: found,
    resume() {
      dispatch({ type: 'findDataRequested', request: found });
      dispatch({ type: 'assistantRequested', text: '', checks: [] });
    },
    discard() {
      forgetPendingRequest(chartId);
      setDiscards((count) => count + 1);
    },
  };
}

/** An optional, validated search that belongs to this draft in this tab. */
export type PendingOffer = {
  request: FindDataRequest;
  resume(): void;
  discard(): void;
} | null;
