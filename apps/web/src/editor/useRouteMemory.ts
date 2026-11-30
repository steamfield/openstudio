/** Remembers each route the editor opens in the editor state. */

import { type Dispatch, useEffect } from 'react';
import type { EditorRoute } from '../app/routes';
import type { EditorAction } from './state/state';

/** Records each Visualize tab the route opens, so the step link can return to it. */
export function useRouteMemory(route: EditorRoute, dispatch: Dispatch<EditorAction>): void {
  useEffect(() => dispatch({ type: 'routeChanged', route }), [route, dispatch]);
}
