import { useEffect, useState } from 'react';
import { EditorProvider } from './editor/EditorProvider';
import { parseRoute, type Route } from './editor/routes';
import { Shell } from './editor/Shell';
import { RecoveryBoundary } from './RecoveryBoundary';
import { Specimen } from './specimen/Specimen';

function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

/** Shows the specimen page on `#/specimen` and the editor on every other hash. */
export function App() {
  const route = useRoute();
  if (route.name === 'specimen') return <Specimen />;
  return (
    <RecoveryBoundary>
      {(restoreDraft) => (
        <EditorProvider restoreDraft={restoreDraft} route={route}>
          <Shell />
        </EditorProvider>
      )}
    </RecoveryBoundary>
  );
}
