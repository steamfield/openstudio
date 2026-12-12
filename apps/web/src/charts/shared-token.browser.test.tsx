/** Token rotation replaces only the credential/page boundary; chart writes use the real server. */
import { parseProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { localServer } from '../test/local-server';
import { network } from '../test/network/browser';
import {
  forwardToServer,
  isPageRequest,
  localRoute,
  requestPath,
} from '../test/network/studio-server';
import { createChartSession, openChart } from './chart-session';
import { startEventsStream } from './events-stream';
import { onFolderChanged } from './library-events';

function refreshedPage(folder: string) {
  return new Response(
    `<meta name="openstudio-server" content='${JSON.stringify({ token: 'rotated', folder, version: '1' })}'>`,
  );
}

test('a stream refresh and a late save refusal for the same token fetch the page once', async () => {
  const local = await localServer();
  const eventRequested = Promise.withResolvers<void>();
  const saveRequested = Promise.withResolvers<void>();
  const releaseEvent = Promise.withResolvers<void>();
  const releaseSave = Promise.withResolvers<void>();
  onTestFinished(() => {
    releaseEvent.resolve();
    releaseSave.resolve();
  });
  const pages: string[] = [];
  const puts: (string | null)[] = [];
  let armed = false;
  network.use(
    localRoute(
      '*',
      () => true,
      async ({ request }) => {
        const path = requestPath(request);
        const credential = request.headers.get('X-OpenStudio-Token');
        if (isPageRequest(request)) {
          pages.push(path);
          return refreshedPage(local.folder);
        }
        if (armed && request.method === 'PUT') puts.push(credential);
        if (
          armed &&
          credential === local.token &&
          (path.endsWith('/events') || request.method === 'PUT')
        ) {
          if (path.endsWith('/events')) {
            eventRequested.resolve();
            await releaseEvent.promise;
          } else {
            saveRequested.resolve();
            await releaseSave.promise;
          }
          return new Response(null, { status: 403 });
        }
        if (credential === 'rotated') {
          const headers = new Headers(request.headers);
          headers.set('X-OpenStudio-Token', local.token);
          return forwardToServer(request, headers);
        }
      },
    ),
  );
  const { store, token, location } = await openStore();
  if (!token) throw new Error('Expected a folder token holder.');
  const [meta] = await store.list();
  if (!meta) throw new Error('Expected the server sample.');
  const opened = await openChart(store, meta.id);
  if (opened.status !== 'ready') throw new Error('Expected a readable chart.');
  const session = createChartSession(store, opened, undefined, location);
  armed = true;
  onTestFinished(startEventsStream({ location, token, fetch: globalThis.fetch.bind(globalThis) }));
  const project = titledChart('Saved after the shared refresh');
  const saving = session.save(project);
  await Promise.all([eventRequested.promise, saveRequested.promise]);
  releaseEvent.resolve();
  // Let the first refresh settle before delivering the other old-token response.
  await expect.poll(() => token.currentToken()).toBe('rotated');
  releaseSave.resolve();
  const result = await saving;
  expect(result).toEqual({ status: 'saved', meta: await store.getMeta(meta.id) });
  expect({ pages, puts }).toEqual({ pages: ['./'], puts: [local.token, 'rotated'] });
  expect(parseProject(await local.readFile(`charts/${meta.id}.studio.json`))).toEqual(project);
});

test('stopping a stream aborts its in-flight page refresh and releases its lock', async () => {
  await localServer();
  const refreshStarted = Promise.withResolvers<void>();
  const refreshing = Promise.withResolvers<Response>();
  onTestFinished(() => refreshing.resolve(new Response(null, { status: 499 })));
  let refreshSignal: AbortSignal | null | undefined;
  const paths: string[] = [];
  network.use(
    localRoute(
      '*',
      () => true,
      ({ request }) => {
        const path = requestPath(request);
        paths.push(path);
        if (!isPageRequest(request)) return new Response(null, { status: 403 });
        refreshSignal = request.signal;
        // The page has stopped waiting once it aborts, so this answer is dropped.
        refreshSignal.addEventListener(
          'abort',
          () => refreshing.resolve(new Response(null, { status: 499 })),
          { once: true },
        );
        refreshStarted.resolve();
        return refreshing.promise;
      },
    ),
  );
  const { token, location } = await openStore();
  if (!token) throw new Error('Expected a folder token holder.');
  const stop = startEventsStream({ location, token, fetch: globalThis.fetch.bind(globalThis) });
  onTestFinished(stop);
  await refreshStarted.promise;
  stop();
  await expect
    .poll(async () => ({
      aborted: refreshSignal?.aborted,
      locks: await navigator.locks.query(),
    }))
    .toEqual({ aborted: true, locks: { held: [], pending: [] } });
  expect(paths).toEqual(['/_studio/v1/events', './']);
});

test('only the holder announces a detected folder switch, once', async () => {
  await localServer();
  network.use(
    localRoute(
      '*',
      () => true,
      ({ request }) =>
        isPageRequest(request)
          ? refreshedPage('/different-folder')
          : new Response(null, { status: 403 }),
    ),
  );
  const notices: string[] = [];
  onTestFinished(onFolderChanged(() => notices.push('unexpected stream notice')));
  const detections: string[] = [];
  const { token, location } = await openStore(undefined, {
    onFolderChange: () => detections.push('holder detected folder change'),
  });
  if (!token) throw new Error('Expected a folder token holder.');
  onTestFinished(startEventsStream({ location, token, fetch: globalThis.fetch.bind(globalThis) }));
  await expect
    .poll(async () => ({ detections, locks: await navigator.locks.query() }))
    .toEqual({
      detections: ['holder detected folder change'],
      locks: { held: [], pending: [] },
    });
  expect(notices).toEqual([]);
});
