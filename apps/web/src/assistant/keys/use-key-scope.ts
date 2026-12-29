/** Supplies the library session and destination that may receive an OpenData key. */
import { parseAppRoute } from '../../app/routes';
import { useChartStore } from '../../app/StoreProvider';
import { fetchDemoSession } from '../../store/demo-session';
import { readDocumentServerTag, refreshServerTag } from '../../store/server-tag';

function draft() {
  const route = parseAppRoute(location.hash);
  if (route.name === 'chart') return route.id;
  if (route.name === 'new' && route.view === 'find') return null;
  return undefined;
}

/** Reads the active owner without exposing a session credential to the handoff.
 * @throws Error when called outside StoreProvider.
 */
export function useKeyScope() {
  const { pendingOwner, location, token } = useChartStore();
  const chartId = draft();
  if (!pendingOwner || chartId === undefined) return null;
  return {
    library: pendingOwner.library,
    owner: pendingOwner.owner,
    chartId,
    current: () => pendingOwner.current() && chartId === draft(),
    async signedIn(signal: AbortSignal) {
      if (location.kind !== 'server') return true;
      // A different tab can end this session without changing the editor's in-memory token.
      if (readDocumentServerTag().present) {
        const page = await refreshServerTag(location.host, fetch, signal);
        return page.status === 'ready' && page.tag.token === token?.currentToken();
      }
      const session = await fetchDemoSession(fetch, signal);
      return session.status === 'member' && session.tag.token === token?.currentToken();
    },
  };
}
