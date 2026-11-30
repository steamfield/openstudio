import '@opendata-ai/openchart-core/styles.css';
import '../styles/app.css';
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { deleteDB } from 'idb';
import { expect, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { chartHash, DEFAULT_ROUTE, parseAppRoute } from '../app/routes';
import { recordFor } from '../charts/chart-record';
import { LIBRARY_DB, openStore } from '../store/open-store';

interface StudioOptions {
  hash?: string;
  project?: StudioProject;
  charts?: StudioProject[];
  viewport?: { width: number; height: number };
}

function setHash(hash: string): void {
  const url = new URL(location.href);
  url.hash = hash;
  history.replaceState(null, '', url);
}

/** Mounts the real app over an isolated library seeded with the supplied charts. */
export async function renderStudio({
  hash,
  project = newProject(structuredClone(revenueSpec)),
  charts = [],
  viewport = { width: 1280, height: 900 },
}: StudioOptions = {}) {
  onTestFinished(async () => {
    await cleanup();
    await deleteDB(LIBRARY_DB);
    localStorage.clear();
    setHash('');
  });

  await deleteDB(LIBRARY_DB);
  const { store } = await openStore();
  const now = Date.now();
  for (const [index, extra] of charts.entries()) {
    await store.put({
      meta: recordFor(extra, null, now - charts.length + index),
      body: serializeProject(extra),
    });
  }
  const { id } = await store.put({
    meta: recordFor(project, null, now),
    body: serializeProject(project),
  });
  const route = hash === undefined ? null : parseAppRoute(hash);
  if (route?.name === 'legacy') setHash(chartHash(id, route.route));
  else setHash(hash ?? chartHash(id, DEFAULT_ROUTE));
  await page.viewport(viewport.width, viewport.height);

  const studio = await render(<App />);
  await expect
    .element(studio.getByText('Opening your charts', { exact: true }))
    .not.toBeInTheDocument();
  await document.fonts.ready;
  return { ...studio, userEvent };
}
