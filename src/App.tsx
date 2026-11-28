import { lazy, Suspense, useEffect, useState } from 'react';
import { parseRoute, type Route } from './editor/routes';
import { Specimen } from './specimen/Specimen';

const LegacyEditor = lazy(() => import('./LegacyEditor'));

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
    <Suspense fallback={null}>
      <LegacyEditor />
    </Suspense>
  );
}
