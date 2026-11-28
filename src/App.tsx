import { useEffect, useState } from 'react';
import { StoreProvider, useChartStore } from './app/StoreProvider';
import { EditorProvider } from './editor/EditorProvider';
import { type AppRoute, chartHash, type EditorRoute, parseAppRoute } from './editor/routes';
import { Shell } from './editor/Shell';
import { LibraryScreen } from './library/LibraryScreen';
import { NewChartScreen } from './library/NewChartScreen';
import { RecoveryBoundary } from './RecoveryBoundary';
import { Specimen } from './specimen/Specimen';

function useRoute(): AppRoute {
  const [route, setRoute] = useState(() => parseAppRoute(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseAppRoute(window.location.hash));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

function LegacyRoute({ route }: { route: EditorRoute }) {
  const { store } = useChartStore();
  useEffect(() => {
    let active = true;
    void store.list().then((charts) => {
      const chart = charts.find(
        ({ status, deletedAt }) => status === 'ok' && deletedAt === undefined,
      );
      if (active) location.replace(chart ? chartHash(chart.id, route) : '#/');
    });
    return () => {
      active = false;
    };
  }, [route, store]);
  return <p className="type-body">Opening your charts</p>;
}

function LibraryRoute({ route }: { route: Exclude<AppRoute, { name: 'specimen' }> }) {
  switch (route.name) {
    case 'library':
      return <LibraryScreen />;
    case 'new':
      return <NewChartScreen />;
    case 'legacy':
      return <LegacyRoute route={route.route} />;
    case 'chart':
      return (
        <RecoveryBoundary key={route.id}>
          {(restoreDraft) => (
            <EditorProvider
              key={route.id}
              chartId={route.id}
              restoreDraft={restoreDraft}
              route={route.route}
            >
              <Shell />
            </EditorProvider>
          )}
        </RecoveryBoundary>
      );
  }
}

/** Opens the requested library screen, chart, or specimen. */
export function App() {
  const route = useRoute();
  if (route.name === 'specimen') return <Specimen />;
  return (
    <StoreProvider>
      <LibraryRoute route={route} />
    </StoreProvider>
  );
}
