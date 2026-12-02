/** The opening request handed from a public-data search to the editor. */
import { type Dispatch, useEffect } from 'react';
import type { ChartSession } from '../charts/chart-session';
import { FIND_DATA_STATE_KEY } from '../opendata/request';
import type { EditorAction } from './state/state';

/** Consumes the opening request once, keeping other navigation state intact. */
export function useFindDataRequest(
  session: ChartSession | null,
  dispatch: Dispatch<EditorAction>,
): void {
  useEffect(() => {
    if (!session || !history.state?.[FIND_DATA_STATE_KEY]) return;
    const { [FIND_DATA_STATE_KEY]: request, ...state } = history.state;
    history.replaceState(state, '');
    dispatch({ type: 'findDataRequested', request });
    dispatch({ type: 'assistantRequested', text: '', checks: [] });
  }, [session, dispatch]);
}
