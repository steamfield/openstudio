/** Author-facing failures through the editor, library, HTTP store and events stream. */
import { parseProject, serializeProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, onTestFinished, test, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { network } from '../test/network/browser';
import {
  forwardToServer,
  isPageRequest,
  localRoute,
  requestPath,
} from '../test/network/studio-server';
import { openedChartId } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';
import { pressSample } from '../test/visualize-step';
import { createChartSession, openChart } from './chart-session';
import { LIBRARY_CHANNEL, onLibraryChange, onStoreReconnect } from './library-events';

function wholeText(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

function observeFailure(method: string) {
  const failures: { status: number; body: unknown }[] = [];
  network.use(
    localRoute(
      method,
      () => true,
      async ({ request }) => {
        const response = await forwardToServer(request);
        if (response.status === 500)
          failures.push({ status: response.status, body: await response.clone().json() });
        return response;
      },
    ),
  );
  return failures;
}

test('a failed Delete keeps the chart and shows the request next step instead of the stopped notice', async () => {
  const failures = observeFailure('DELETE');
  const studio = await renderStudio({
    store: 'local',
    hash: '#/',
    project: titledChart('Keep this chart'),
  });
  const library = studio.getByRole('main');
  const rows = library.getByRole('list', { name: 'Charts', exact: true }).getByRole('listitem');
  await expect
    .element(library.getByRole('link', { name: 'Keep this chart', exact: true }))
    .toBeVisible();
  const before = rows.elements().map((row) => row.textContent);
  if (!studio.local) throw new Error('Expected a local server.');
  await studio.local.blockWrites();
  await library.getByRole('button', { name: 'Actions for Keep this chart', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(library.getByRole('alert'))
    .toMatchTextContent(
      wholeText(
        'Could not delete the chart. OpenStudio could not complete the request. Try again, or reload the page.',
      ),
    );
  expect(rows.elements().map((row) => row.textContent)).toEqual(before);
  expect(failures).toEqual([
    {
      status: 500,
      body: {
        error: {
          code: 'internal',
          message: 'Internal server error.',
          requestId: expect.any(String),
        },
      },
    },
  ]);
});

test('a failed save keeps the edited canvas and shows a next step without server details', async () => {
  const failures = observeFailure('PUT');
  const studio = await renderStudio({ store: 'local', project: titledChart('Before failure') });
  if (!studio.local) throw new Error('Expected a local server.');
  const path = `charts/${openedChartId()}.studio.json`;
  const before = await studio.local.readFile(path);
  const restore = await studio.local.blockWrites();
  const log = vi.spyOn(console, 'error');
  onTestFinished(() => log.mockRestore());
  await renameDocument(studio, 'Kept after failure');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('alert'))
    .toMatchTextContent(
      wholeText(
        "Your changes are not saved to the chart's fileOpenStudio could not write the chart's file. Try again, or download the project.Try againDownload project",
      ),
    );
  expect(
    notice
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Dismiss notification', 'Try again', 'Download project']);
  await expect.element(notice.getByRole('status')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('img', { name: /Kept after failure/ }).first())
    .toBeInTheDocument();
  expect(await studio.local.readFile(path)).toBe(before);
  expect(failures).toEqual([
    {
      status: 500,
      body: {
        error: {
          code: 'internal',
          message: 'Internal server error.',
          requestId: expect.any(String),
        },
      },
    },
  ]);
  expect(log.mock.calls).toEqual([
    [
      'Could not save the chart.',
      expect.objectContaining({
        name: 'StoreUnavailableError',
        cause: failures[0],
      }),
    ],
  ]);
  await restore();
  await notice.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  expect(parseProject(await studio.local.readFile(path)).spec.chrome?.title).toBe(
    'Kept after failure',
  );
  await expect.element(notice).not.toBeInTheDocument();
});

// Only the server boundary is replaced: the app still uses openStore, its real shared
// token holder, the HTTP store and the stream. Chart requests reach the real local server.
function refreshConnection(differentFolder = false, trigger: 'stream' | 'save' = 'stream') {
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let intercepted = false;
  let armed = false;
  let streamSignal: AbortSignal | null | undefined;
  const requests: { path: string; token: string | null; method?: string }[] = [];
  const reconnected = Promise.withResolvers<void>();
  onTestFinished(
    onStoreReconnect(() => {
      if (intercepted || trigger === 'save') reconnected.resolve();
    }),
  );
  network.use(
    localRoute(
      '*',
      () => true,
      async ({ request }) => {
        const path = requestPath(request);
        const token = request.headers.get('X-OpenStudio-Token');
        const sent = {
          path,
          token,
          ...(request.method === 'GET' ? {} : { method: request.method }),
        };
        if (path.endsWith('/events')) streamSignal = request.signal;
        if (
          !intercepted &&
          (trigger === 'stream' ? path.endsWith('/events') : armed && request.method === 'PUT')
        ) {
          intercepted = true;
          await release.promise;
          requests.push(sent);
          return new Response(null, { status: 403 });
        }
        if (isPageRequest(request)) {
          requests.push(sent);
          const content = document.querySelector<HTMLMetaElement>(
            'meta[name="openstudio-server"]',
          )?.content;
          if (!content) throw new Error('Expected the local server tag.');
          const tag = JSON.parse(content);
          tag.token = 'refreshed-token';
          if (differentFolder) tag.folder = '/another-folder';
          return new Response(`<meta name="openstudio-server" content='${JSON.stringify(tag)}'>`);
        }
        if (intercepted && token === 'refreshed-token') {
          requests.push(sent);
          const content = document.querySelector<HTMLMetaElement>(
            'meta[name="openstudio-server"]',
          )?.content;
          if (!content) throw new Error('Expected the local server tag.');
          const headers = new Headers(request.headers);
          headers.set('X-OpenStudio-Token', JSON.parse(content).token);
          return forwardToServer(request, headers);
        }
      },
    ),
  );
  return {
    release() {
      armed = true;
      release.resolve();
    },
    requests,
    reconnected: reconnected.promise,
    streamStopped: () => streamSignal?.aborted,
  };
}

test('a token refresh by the stream supplies the next save with one page fetch', async () => {
  const connection = refreshConnection();
  const studio = await renderStudio({ store: 'local', project: titledChart('Before refresh') });
  if (!studio.local) throw new Error('Expected a local server.');
  const id = openedChartId();
  const foreign = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => foreign.close());
  const barrier = Promise.withResolvers<void>();
  onTestFinished(
    onLibraryChange((id) => {
      if (id === 'foreign-barrier') barrier.resolve();
    }),
  );
  foreign.postMessage({ type: 'folder-changed' });
  foreign.postMessage({ type: 'changed', id: 'foreign-barrier', revision: 1 });
  await barrier.promise;
  connection.release();
  await connection.reconnected;
  await renameDocument(studio, 'Saved with refreshed token');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  const saved = parseProject(await studio.local.readFile(`charts/${id}.studio.json`));
  expect(saved).toEqual(titledChart('Saved with refreshed token'));
  expect(connection.requests.filter(({ path }) => path === './')).toEqual([
    { path: './', token: null },
  ]);
  expect(
    connection.requests.filter(
      ({ path, method }) => path.endsWith(`/charts/${id}`) && method === 'PUT',
    ),
  ).toEqual([
    { path: expect.stringContaining(`/charts/${id}`), token: 'refreshed-token', method: 'PUT' },
  ]);
});

test('a stream folder switch stops reconnecting and surfaces the same reload step in the editor and library', async () => {
  const connection = refreshConnection(true);
  const studio = await renderStudio({
    store: 'local',
    project: titledChart('Original folder chart'),
  });
  if (!studio.local) throw new Error('Expected a local server.');
  const path = `charts/${openedChartId()}.studio.json`;
  const before = await studio.local.readFile(path);
  connection.release();
  const sentence = 'OpenStudio is now serving another folder. Reload the page.';
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Application notice' })
        .getByText(sentence, { exact: true }),
    )
    .toBeVisible();
  await renameDocument(studio, 'Kept in original tab');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }).getByRole('alert'))
    .toMatchTextContent(
      wholeText(`Your changes are not saved to the chart's file${sentence}Download project`),
    );
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const library = studio.getByRole('main');
  await expect
    .element(library.getByRole('alert'))
    .toMatchTextContent(wholeText(`Could not load your charts${sentence}`));
  await expect
    .element(library.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  expect(await studio.local.readFile(path)).toBe(before);
  expect(connection.requests).toEqual([
    { path: '/_studio/v1/events', token: studio.local.token },
    { path: './', token: null },
  ]);
});

test('HTTP saves ignore caller metadata even with a browser location', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  if (!studio.local) throw new Error('Expected a local server.');
  const { store } = await openStore();
  const [meta] = await store.list();
  if (!meta) throw new Error('Expected a saved chart.');
  const id = meta.id;
  const opened = await openChart(store, id);
  if (opened.status !== 'ready') throw new Error('Expected a readable chart.');
  const session = createChartSession(
    store,
    opened,
    {
      now: () => 0,
      thumbnail() {
        throw new Error('The session rendered a redundant thumbnail.');
      },
    },
    { kind: 'browser' },
  );
  const project = titledChart('Derived on the server');
  const result = await session.save(project);
  expect(result).toMatchObject({
    status: 'saved',
    meta: {
      title: 'Derived on the server',
      revision: opened.revision + 1,
      status: 'ok',
      thumbnail: expect.any(String),
    },
  });
  expect(parseProject(await studio.local.readFile(`charts/${id}.studio.json`))).toEqual(
    parseProject(serializeProject(project)),
  );
});

test('a folder switch discovered by a save stops the active stream and keeps the same reload sentence', async () => {
  const connection = refreshConnection(true, 'save');
  const studio = await renderStudio({
    store: 'local',
    project: titledChart('Before folder switch'),
  });
  if (!studio.local) throw new Error('Expected a local server.');
  const id = openedChartId();
  const before = await studio.local.readFile(`charts/${id}.studio.json`);
  await connection.reconnected;
  connection.release();
  await renameDocument(studio, 'Kept after folder switch');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  const sentence = 'OpenStudio is now serving another folder. Reload the page.';
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }).getByRole('alert'))
    .toMatchTextContent(
      wholeText(`Your changes are not saved to the chart's file${sentence}Download project`),
    );
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Application notice' })
        .getByText(sentence, { exact: true }),
    )
    .toBeVisible();
  expect(connection.streamStopped()).toBe(true);
  expect(connection.requests).toEqual([
    { path: expect.stringContaining(`/charts/${id}`), token: studio.local.token, method: 'PUT' },
    { path: './', token: null },
  ]);
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toBe(before);
});

test.each(['failed', 'stopped'] as const)(
  'a sample creation that is %s uses the shared library refusal and keeps the current chart',
  async (failure) => {
    const studio = await renderStudio({
      store: 'local',
      hash: '#/data',
      project: titledChart('Keep the current chart'),
    });
    if (!studio.local) throw new Error('Expected a local server.');
    const hash = location.hash;
    const before = await studio.local.readFile(`charts/${openedChartId()}.studio.json`);
    if (failure === 'failed') await studio.local.blockWrites();
    else await studio.local.stop();
    await pressSample(studio, 'A clear comparison');
    const detail =
      failure === 'failed'
        ? 'OpenStudio could not complete the request. Try again, or reload the page.'
        : 'OpenStudio on this computer stopped. Start it again, then try again.';
    await expect
      .element(studio.getByRole('region', { name: 'Notification', exact: true }).getByRole('alert'))
      .toMatchTextContent(wholeText(`The chart was not created. ${detail}`));
    expect(location.hash).toBe(hash);
    expect(await studio.local.readFile(`charts/${openedChartId()}.studio.json`)).toBe(before);
  },
);

test('a later autosave clears the file write failure', async () => {
  const studio = await renderStudio({ store: 'local', project: titledChart('Before failure') });
  if (!studio.local) throw new Error('Expected a local server.');
  const restore = await studio.local.blockWrites();
  await renameDocument(studio, 'Not written');
  const failure = studio.getByText("Your changes are not saved to the chart's file", {
    exact: true,
  });
  await expect.element(failure).toBeVisible();
  await restore();
  await renameDocument(studio, 'Written now');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.element(failure).not.toBeInTheDocument();
  expect(
    parseProject(await studio.local.readFile(`charts/${openedChartId()}.studio.json`)).spec.chrome
      ?.title,
  ).toBe('Written now');
});
