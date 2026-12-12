/** Shared helpers for the live-changes browser tests: project builders, outside writes and the request tracer. */

import type { StudioProject } from '@openstudio/core/project';
import { expect, onTestFinished } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { onLibraryChange, onStoreReconnect } from '../charts/library-events';
import { network } from '../test/network/browser';
import { forwardToServer, localRoute, requestPath, STUDIO_V1 } from '../test/network/studio-server';
import type { renderStudio } from '../test/studio';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export function pretty(project: StudioProject) {
  return JSON.stringify(project, null, 2);
}

export function titled(project: StudioProject, title: string): StudioProject {
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}

export function path() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return `charts/${route.id}.studio.json`;
}

export function title(studio: Studio, name: string) {
  return studio.getByRole('button', { name: `${name}, document menu`, exact: true });
}

// The trailing store read is also an ordering barrier: it forces the watcher to reconcile
// the file, then the real SSE event must arrive before a negative UI assertion counts.
export async function outsideWrite(studio: Studio, project: StudioProject) {
  if (!studio.local) throw new Error('Expected a local server.');
  const received = Promise.withResolvers<void>();
  const route = parseAppRoute(location.hash);
  const unsubscribe = onLibraryChange((id) => {
    if (route.name === 'chart' && id === route.id) received.resolve();
  });
  onTestFinished(unsubscribe);
  await studio.local.writeFile(path(), pretty(project));
  const response = await studio.local.request('/charts');
  expect(response.status).toBe(200);
  await received.promise;
  unsubscribe();
}

export interface RequestTrace {
  readonly requests: { method: string; path: string }[];
  /** Starts the trace once the chart's open-time reads have finished. */
  start(): Promise<void>;
}

// A folder session reads its chart when it opens and again after subscribing, and the events
// stream's first connection asks a subscribed session to check once more. Whether that third
// read happens depends on whether the session subscribed before the stream connected, so a
// trace starts only once the reconnect was announced and a chart read that began after it has
// finished with none in flight: the reconnect's own read, or the subscribe read when the
// session subscribed later. The trace then holds only the requests the test's own steps cause.
export function traceRequests(
  afterResponse: (request: Request) => Promise<void> = async () => {},
): RequestTrace {
  const requests: { method: string; path: string }[] = [];
  let tracing = false;
  let reconnected = false;
  let chartReads = 0;
  let readsAfterReconnect = 0;
  let readsInFlight = 0;
  onTestFinished(onStoreReconnect(() => (reconnected = true)));
  network.use(
    localRoute(
      '*',
      (path) => path.startsWith(`${STUDIO_V1}/`),
      async ({ request }) => {
        const path = requestPath(request);
        const method = request.method;
        const chartRead = method === 'GET' && /^\/_studio\/v1\/charts\/[^/]+$/.test(path);
        // A chart read ends with its assistant record's read, which follows a found chart.
        const assistantRead =
          method === 'GET' && /^\/_studio\/v1\/charts\/[^/]+\/assistant$/.test(path);
        if (tracing) requests.push({ method, path });
        else if (chartRead) {
          chartReads += 1;
          if (reconnected) readsAfterReconnect += 1;
          readsInFlight += 1;
        }
        let found = false;
        try {
          const response = await forwardToServer(request);
          found = response.ok;
          if (tracing) await afterResponse(request);
          return response;
        } finally {
          if (!tracing && ((chartRead && !found) || assistantRead)) readsInFlight -= 1;
        }
      },
    ),
  );
  return {
    requests,
    async start() {
      await expect
        .poll(() => ({
          reconnected,
          settled: chartReads >= 2 && readsAfterReconnect >= 1 && readsInFlight === 0,
        }))
        .toEqual({ reconnected: true, settled: true });
      tracing = true;
    },
  };
}
