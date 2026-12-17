/** The find-data request's life in the editor: the opening handoff, tab storage and reopening. */

import { isPendingData } from '@openstudio/core/pending-data';
import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { StoreToken } from '@openstudio/library/served-request';
import { type Dispatch, useEffect, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import type { ChartSession } from '../charts/chart-session';
import {
  forgetPendingRequest,
  forgetPendingSearches,
  keepPendingRequest,
  type PendingScope,
  pendingScope,
  readPendingRequest,
} from '../opendata/pending-request';
import { FIND_DATA_STATE_KEY, type FindDataRequest, isFindDataRequest } from '../opendata/request';
import type { EditorAction, EditorState } from './state/state';

/** This chart's tab-storage scope: undefined while it is worked out, null when unverifiable. */
function usePendingScope(chartId: string): PendingScope | null | undefined {
  const { location, token: credential } = useChartStore();
  const [scope, setScope] = useState<{ for: string; value: PendingScope | null }>();
  // Read on each render: a served store's token changes when its session is refreshed.
  const token = chartId ? currentToken(credential) : null;
  const key = JSON.stringify([chartId, location, token]);
  useEffect(() => {
    if (!chartId) return;
    let active = true;
    const owned = token === false ? Promise.resolve(null) : pendingScope(chartId, location, token);
    void owned.then(
      (value) => {
        if (active) setScope({ for: key, value });
      },
      (cause: unknown) => {
        console.error('Could not work out who owns the saved data search.', {
          errorClass: cause instanceof Error ? cause.name : typeof cause,
        });
        if (active) setScope({ for: key, value: null });
      },
    );
    return () => {
      active = false;
    };
  }, [chartId, location, token, key]);
  return scope?.for === key ? scope.value : undefined;
}

/** The served store's current token, null for an unserved one, or false when it has none to give. */
function currentToken(credential: StoreToken | undefined): string | null | false {
  if (!credential) return null;
  try {
    return credential.currentToken();
  } catch (cause) {
    if (cause instanceof StoreFolderChangedError) return false;
    throw cause;
  }
}

/**
 * Consumes the opening request once, keeping other navigation state intact, and mirrors the
 * chart's pending request into this tab's storage. The stored copy goes once the open chart's
 * request is answered (an import, a paste or an accepted data plan), once the chart has source
 * columns, or when the editor is signed out.
 */
export function useFindDataRequest(
  session: ChartSession | null,
  dispatch: Dispatch<EditorAction>,
  chartId: string,
  state: Pick<EditorState, 'findDataRequest' | 'history' | 'signedOut'>,
): PendingOffer {
  useEffect(() => {
    if (!session || !history.state?.[FIND_DATA_STATE_KEY]) return;
    const { [FIND_DATA_STATE_KEY]: request, ...rest } = history.state;
    history.replaceState(rest, '');
    if (!isFindDataRequest(request)) return;
    dispatch({ type: 'findDataRequested', request });
    dispatch({ type: 'assistantRequested', text: '', checks: [] });
  }, [session, dispatch]);

  const { findDataRequest: request, signedOut } = state;
  const pending = session !== null && isPendingData(state.history.present);
  const scope = usePendingScope(pending && !signedOut ? chartId : '');
  const [saved, setSaved] = useState<{ scope: PendingScope; request: FindDataRequest }>();
  useEffect(() => {
    if (!session) return;
    if (signedOut) forgetPendingSearches();
    else if (!pending) forgetPendingRequest(chartId);
    else if (scope && request) keepPendingRequest(scope, request);
    else if (scope) {
      const read = readPendingRequest(scope);
      setSaved(read.kind === 'found' ? { scope, request: read.request } : undefined);
      return;
    }
    setSaved(undefined);
  }, [session, chartId, scope, request, pending, signedOut]);
  if (!pending || signedOut || request || !saved || saved.scope !== scope) return null;
  return {
    request: saved.request,
    resume() {
      dispatch({ type: 'findDataRequested', request: saved.request });
      dispatch({ type: 'assistantRequested', text: '', checks: [] });
    },
    discard() {
      forgetPendingRequest(chartId);
      setSaved(undefined);
    },
  };
}

/** An optional, validated search that belongs to this draft in this tab. */
export type PendingOffer = {
  request: FindDataRequest;
  resume(): void;
  discard(): void;
} | null;
