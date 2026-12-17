/** The find-data request's life in the editor: the opening handoff, tab storage and reopening. */
import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { StoreToken } from '@openstudio/library/served-request';
import { type Dispatch, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import type { ChartSession } from '../charts/chart-session';
import {
  forgetPendingRequest,
  keepPendingRequest,
  type PendingRead,
  type PendingScope,
  pendingScope,
  readPendingRequest,
} from '../opendata/pending-request';
import { FIND_DATA_STATE_KEY, type FindDataRequest, isFindDataRequest } from '../opendata/request';
import { useEditor } from './EditorProvider';
import { hasSourceColumns } from './state/source-data';
import type { EditorAction, EditorState } from './state/state';

/** This chart's tab-storage scope: undefined while it is worked out, null when unverifiable. */
function usePendingScope(chartId: string): PendingScope | null | undefined {
  const { location, token: credential } = useChartStore();
  const [scope, setScope] = useState<{ for: string; value: PendingScope | null }>();
  // Read on each render: a served store's token changes when its session is refreshed.
  const token = currentToken(credential);
  const key = JSON.stringify([chartId, location, token]);
  useEffect(() => {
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
): void {
  useEffect(() => {
    if (!session || !history.state?.[FIND_DATA_STATE_KEY]) return;
    const { [FIND_DATA_STATE_KEY]: request, ...rest } = history.state;
    history.replaceState(rest, '');
    if (!isFindDataRequest(request)) return;
    dispatch({ type: 'findDataRequested', request });
    dispatch({ type: 'assistantRequested', text: '', checks: [] });
  }, [session, dispatch]);

  const scope = usePendingScope(chartId);
  const { findDataRequest: request, signedOut } = state;
  const present = state.history.present;
  const filled = useMemo(() => hasSourceColumns(present), [present]);
  const previous = useRef<{ session: ChartSession | null; request: FindDataRequest | null }>({
    session: null,
    request: null,
  });
  useEffect(() => {
    const before = previous.current;
    previous.current = { session, request };
    if (!session) return;
    // A request that ends while its chart stays open was answered: an import, a paste or an
    // accepted data plan, which may leave a chart that isn't a table without source columns.
    const answered = before.session === session && before.request !== null && request === null;
    if (filled || signedOut || answered) forgetPendingRequest(chartId);
    else if (request && scope) keepPendingRequest(scope, request);
  }, [session, chartId, scope, request, filled, signedOut]);
}

/** What the Data step offers for a draft that has no rows and no search under way. */
export type PendingOffer =
  | { kind: 'none' }
  /** This tab kept the chart's search: resume it without sending, or discard it. */
  | { kind: 'resume'; request: FindDataRequest; resume(): void; discard(): void }
  /** Tab storage was refused, unreadable or not this owner's to verify: start a fresh search. */
  | { kind: 'search' };

/** Reads this chart's kept search when the chart reopens with no rows. */
export function usePendingFindData(): PendingOffer {
  const { chartId, state, dispatch } = useEditor();
  const scope = usePendingScope(chartId);
  const present = state.history.present;
  const filled = useMemo(() => hasSourceColumns(present), [present]);
  const active = state.findDataRequest !== null;
  const [read, setRead] = useState<PendingRead>({ kind: 'none' });
  useEffect(() => {
    if (scope === undefined || filled || active) setRead({ kind: 'none' });
    else setRead(scope ? readPendingRequest(scope) : { kind: 'unavailable' });
  }, [scope, filled, active]);
  const resume = useCallback(
    (request: FindDataRequest) => {
      dispatch({ type: 'findDataRequested', request });
      dispatch({ type: 'assistantRequested', text: '', checks: [] });
    },
    [dispatch],
  );
  const discard = useCallback(() => {
    forgetPendingRequest(chartId);
    setRead({ kind: 'none' });
  }, [chartId]);
  if (filled || active) return { kind: 'none' };
  if (read.kind === 'found')
    return {
      kind: 'resume',
      request: read.request,
      resume: () => resume(read.request),
      discard,
    };
  return read.kind === 'none' ? { kind: 'none' } : { kind: 'search' };
}
