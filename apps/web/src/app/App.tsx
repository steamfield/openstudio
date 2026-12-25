import { served } from '@openstudio/library/location';
/** Coordinates the application routes and chart presence. */
import { useEffect, useRef, useState } from 'react';
import { AdminScreen } from '../admin/AdminScreen';
import { onFolderChanged } from '../charts/library-events';
import { startPresence } from '../charts/presence';
import { EditorProvider } from '../editor/EditorProvider';
import { ChartOpening, OpeningChart } from '../editor/OpeningChart';
import { Shell } from '../editor/Shell';
import { FindDataScreen } from '../library/FindDataScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { NewChartScreen } from '../library/NewChartScreen';
import { OpenLinkScreen } from '../library/OpenLinkScreen';
import { QuickSwitcher } from '../library/QuickSwitcher';
import { openLibraryChart } from '../library/useLibraryActions';
import type { DatasetSearchCache } from '../opendata/use-dataset-search';
import { Specimen } from '../specimen/Specimen';
import { ThemeEditorScreen } from '../theme-editor/ThemeEditorScreen';
import { requestLeave } from './leave-guard';
import { useOpeningStep } from './Opening';
import { RecoveryBoundary } from './RecoveryBoundary';
import { RouteBoundary } from './RouteBoundary';
import { type AppRoute, chartHash, type EditorRoute, parseAppRoute } from './routes';
import { StoreProvider, useChartStore } from './StoreProvider';

function useRoute(): AppRoute {
  const [route, setRoute] = useState(() => parseAppRoute(window.location.hash));
  const acceptedHash = useRef(window.location.hash);
  const acceptedState = useRef<unknown>(history.state);
  useEffect(() => {
    const update = () => {
      const next = window.location.hash;
      if (next === acceptedHash.current) return;
      const nextState: unknown = history.state;
      let proceeded = false;
      const proceed = () => {
        proceeded = true;
        acceptedHash.current = next;
        acceptedState.current = nextState;
        history.replaceState(nextState, '', next);
        setRoute(parseAppRoute(next));
      };
      if (parseAppRoute(acceptedHash.current).name === 'chart') proceed();
      else requestLeave(proceed);
      // A held Back/Forward must not replace the entry the browser just reached.
      if (!proceeded) history.pushState(acceptedState.current, '', acceptedHash.current || '#/');
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

function LegacyRoute({ route }: { route: EditorRoute }) {
  const { store } = useChartStore();
  useEffect(() => {
    let active = true;
    void store.list().then(
      (charts) => {
        const chart = charts.find(
          ({ status, deletedAt }) => status === 'ok' && deletedAt === undefined,
        );
        if (active) location.replace(chart ? chartHash(chart.id, route) : '#/');
      },
      (cause: unknown) => {
        console.error('Could not open a chart from an old link.', cause);
        if (active) location.replace('#/');
      },
    );
    return () => {
      active = false;
    };
  }, [route, store]);
  const workspace = useOpeningStep(true);
  return workspace ? null : <OpeningChart step={route.name} />;
}

function FolderPresence({ route }: { route: AppRoute }) {
  const library = useChartStore();
  const latestRoute = useRef(route);
  latestRoute.current = route;
  const presence = useRef<ReturnType<typeof startPresence> | null>(null);
  // Report changes to an existing session first. A new session sends its own
  // initial report in startPresence, including on a direct chart link.
  useEffect(() => {
    latestRoute.current = route;
    presence.current?.report();
  }, [route]);
  useEffect(() => {
    if (!served(library.location) || !library.token) return;
    let active = true;
    let latestOpen = 0;
    const stopFolder = onFolderChanged(() => {
      active = false;
    });
    const handle = startPresence({
      token: library.token,
      fetch: globalThis.fetch.bind(globalThis),
      chart: () => (latestRoute.current.name === 'chart' ? latestRoute.current.id : null),
      open: (id) => {
        const source = latestRoute.current;
        const hash = location.hash;
        // A newer open request replaces this one, even while both wait on the same save.
        const request = ++latestOpen;
        const isCurrent = () =>
          active &&
          request === latestOpen &&
          latestRoute.current === source &&
          location.hash === hash;
        // A grid cell keeps its draft until blur. Commit it before saving pending edits.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        queueMicrotask(() => {
          if (!isCurrent()) return;
          requestLeave(() => {
            if (!isCurrent()) return;
            // Read the step after the save, so a chart waiting for data opens on Data as its row does.
            void library.store
              .getMeta(id)
              .then(
                (meta) => meta ?? { id },
                (cause: unknown) => {
                  console.error('Could not read the requested chart.', cause);
                  return { id };
                },
              )
              .then((meta) => {
                if (isCurrent()) openLibraryChart(meta);
              });
          });
        });
      },
    });
    presence.current = handle;
    return () => {
      active = false;
      stopFolder();
      presence.current = null;
      handle.stop();
    };
  }, [library]);
  return null;
}

function LibraryRoute({
  route,
  searchCache,
}: {
  route: Exclude<AppRoute, { name: 'specimen' }>;
  searchCache: DatasetSearchCache;
}) {
  switch (route.name) {
    case 'library':
      return <LibraryScreen place={route.place ?? 'all'} />;
    case 'admin':
      return <AdminScreen tab={route.tab} />;
    case 'themes':
      return <ThemeEditorScreen id={route.id} back={route.back} />;
    case 'new':
      return route.view === 'find' ? (
        <FindDataScreen query={route.q} cache={searchCache} projectId={route.projectId} />
      ) : (
        <NewChartScreen projectId={route.projectId} />
      );
    case 'open':
      return <OpenLinkScreen parameters={route.parameters} />;
    case 'legacy':
      return <LegacyRoute route={route.route} />;
    case 'chart':
      return (
        <RecoveryBoundary key={route.id}>
          <ChartOpening step={route.route.name}>
            <EditorProvider key={route.id} chartId={route.id} route={route.route}>
              <Shell />
            </EditorProvider>
          </ChartOpening>
        </RecoveryBoundary>
      );
  }
}

/** What makes a route a new screen; a second chart link starts over rather than reusing the first. */
function boundaryKey(route: AppRoute): string {
  if (route.name === 'new') return `new/${route.view ?? ''}`;
  if (route.name === 'open') return `open?${route.parameters}`;
  return route.name;
}

/** Opens the requested library screen, chart, or specimen. */
export function App() {
  const route = useRoute();
  const searchCache = useRef<DatasetSearchCache>(new Map());
  if (route.name === 'specimen') {
    return (
      <RouteBoundary key={route.name}>
        <Specimen />
      </RouteBoundary>
    );
  }
  return (
    <StoreProvider>
      <FolderPresence route={route} />
      <QuickSwitcher route={route}>
        <RouteBoundary key={boundaryKey(route)}>
          <LibraryRoute route={route} searchCache={searchCache.current} />
        </RouteBoundary>
      </QuickSwitcher>
    </StoreProvider>
  );
}
