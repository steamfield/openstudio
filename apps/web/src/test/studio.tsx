import '@opendata-ai/openchart-core/styles.css';
import '../styles/app.css';
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { recordFor } from '@openstudio/library/chart-record';
import type { ThemeRecord } from '@openstudio/library/theme-types';
import { deleteDB } from 'idb';
import { expect, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, type RenderResult, render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { chartHash, DEFAULT_ROUTE, parseAppRoute } from '../app/routes';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { type LocalServer, localServer } from './local-server';
import { seedRawThemes, seedThemes } from './storage';

interface StudioOptions {
  store?: 'local';
  hash?: string;
  project?: StudioProject;
  empty?: boolean;
  /** Change the page or server between seeding browser data and opening the app; gets the local server, if any. */
  beforeMount?: (local?: LocalServer) => void | Promise<void>;
  charts?: StudioProject[];
  themes?: {
    stored?: StudioTheme[];
    defaultId?: string | null;
    assets?: Uint8Array[];
    raw?: ThemeRecord[];
  };
  viewport?: { width: number; height: number };
}

/** Sets a route before mounting the editor, without firing hashchange. */
export function setHash(hash: string): void {
  const url = new URL(location.href);
  url.hash = hash;
  history.replaceState(null, '', url);
}

/**
 * Waits until the app has mounted and opened its library. Production React has no `act()`, so
 * `render` returns before the first commit, when the opening notice is not on the page yet.
 * Every route draws a top bar (`banner`) or, for the specimen and the error screens, a `main`
 * region, and neither exists while the library or the chart is still opening.
 */
async function waitForMountedApp(studio: RenderResult): Promise<void> {
  const landmark = studio.getByRole('banner').or(studio.getByRole('main')).first();
  await expect.element(landmark).toBeInTheDocument();
  await expect
    .element(studio.getByText('Opening your charts', { exact: true }))
    .not.toBeInTheDocument();
}

/** Mounts the real app over an isolated library seeded with the supplied charts. */
export async function renderStudio({
  store: storeMode,
  hash,
  empty = false,
  beforeMount,
  // Existing-library tests start with one chart unless a first-run journey asks for none.
  project = newProject(structuredClone(revenueSpec)),
  charts = [],
  themes,
  viewport = { width: 1280, height: 900 },
}: StudioOptions = {}) {
  const local = storeMode === 'local' ? await localServer() : undefined;
  onTestFinished(async () => {
    await cleanup();
    await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
    localStorage.clear();
    // A draft's search is kept in tab storage; drop it so the next test starts with none.
    sessionStorage.clear();
    setHash('');
  });

  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB)]);
  if (themes) {
    await seedThemes(themes);
    if (themes.raw) await seedRawThemes(themes.raw, indexedDB);
  }
  const { store } = await openStore();
  async function seed(project: StudioProject, now: number) {
    const body = serializeProject(project);
    const meta = recordFor(project, null, now);
    if (!local) return store.put({ meta, body });
    const response = await local.request(`/charts/${meta.id}`, {
      method: 'PUT',
      headers: { 'If-None-Match': '*', 'Content-Type': 'text/plain' },
      body,
    });
    if (!response.ok)
      throw new Error(`Could not seed local chart ${meta.id}: HTTP ${response.status}.`);
    return meta;
  }
  const now = Date.now();
  for (const [index, extra] of charts.entries()) {
    await seed(extra, now - charts.length + index);
  }
  const id = empty ? undefined : (await seed(project, now)).id;
  const route = hash === undefined ? null : parseAppRoute(hash);
  if (!id) setHash(hash ?? '#/');
  else if (route?.name === 'legacy') setHash(chartHash(id, route.route));
  else setHash(hash ?? chartHash(id, DEFAULT_ROUTE));
  // Browser files reuse their viewport between tests. Avoid a provider round trip and resize
  // when the next test asks for the size already in use; custom viewport cases still resize.
  if (window.innerWidth !== viewport.width || window.innerHeight !== viewport.height)
    await page.viewport(viewport.width, viewport.height);

  await beforeMount?.(local);
  const studio = await render(<App />);
  await waitForMountedApp(studio);
  await document.fonts.ready;
  return { ...studio, userEvent, ...(local ? { local } : {}) };
}
