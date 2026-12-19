import { afterEach, describe, expect, it } from 'bun:test';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import {
  ChartNotFoundError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import { createHttpStore } from '@openstudio/library/http-store';
import { readServerTag } from '@openstudio/library/location';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { describeProjectStore } from '@openstudio/library/test/describe-project-store';
import { tokenHolder } from '@openstudio/library/test/store-token';
import { type RunningServer, startServer } from '../../src/server';
import { testApp } from '../helpers/app';
import { upstream } from '../helpers/upstream';
import { wireUpstreams } from '../helpers/upstream.test-support';

const servers: RunningServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

async function connect(options: Parameters<typeof testApp>[0] = {}) {
  const fixture = testApp(options);
  const server = await startServer(fixture.app, 0);
  servers.push(server);
  const base = `http://127.0.0.1:${server.port}`;
  return {
    ...fixture,
    base,
    store: createHttpStore(base, { fetch, token: tokenHolder('test-token', async () => null) }),
  };
}

describe('HTTP store over a real socket and memory-backed createApp', () => {
  describeProjectStore(
    { describe, it, expect },
    async () => (await connect({ now: () => 1000 })).store,
  );
  describeChartStore(
    { describe, it, expect },
    async ({ now }) => (await connect({ now })).store,
    'derived-meta',
  );
});

it('keeps list metadata and a replaceable copy of the misnamed file names', async () => {
  let misnamed = ['bad name.studio.json', 'bad_name.studio.json'];
  const { store } = await connect({
    store: { ...createMemoryStore(), misnamed: async () => misnamed },
  });
  expect(store.folderProblems()).toEqual([]);
  const meta = await store.put(chartFixture());
  expect([await store.list(), store.folderProblems()]).toEqual([[meta], misnamed]);
  store.folderProblems().push('mutation');
  expect(store.folderProblems()).toEqual(misnamed);
  misnamed = [];
  expect([await store.list(), store.folderProblems()]).toEqual([[meta], []]);
});

it('refreshes ./ once on 403, reads its escaped tag, retries with the new token and retains it', async () => {
  const { app } = testApp();
  const server = await startServer(app, 0);
  servers.push(server);
  const base = `http://127.0.0.1:${server.port}`;
  const requests: [string, string | null][] = [];
  const transport = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      requests.push([String(input), new Headers(init?.headers).get('X-OpenStudio-Token')]);
      return fetch(input, init);
    },
    { preconnect: fetch.preconnect },
  );
  const store = createHttpStore(base, {
    fetch: transport,
    token: tokenHolder('expired', async () => {
      const html = await (await transport(new URL('./', `${base}/`))).text();
      return (
        readServerTag(html.match(/<meta name="openstudio-server" content="([^"]*)">/)?.[1] ?? null)
          ?.token ?? null
      );
    }),
  });
  const meta = await store.put(chartFixture());
  expect(await store.get(meta.id)).toEqual({ meta, body: chartFixture().body });
  expect(requests).toEqual([
    [`${base}/_studio/v1/charts/chart-1`, 'expired'],
    [`${base}/`, null],
    [`${base}/_studio/v1/charts/chart-1`, 'test-token'],
    [`${base}/_studio/v1/charts/chart-1`, 'test-token'],
    [`${base}/_studio/v1/charts/chart-1/assistant`, 'test-token'],
  ]);
});

it('a second 403 is stopped and does not refresh or retry again', async () => {
  const server = await startServer(testApp().app, 0);
  servers.push(server);
  const base = `http://127.0.0.1:${server.port}`;
  const exchanges: string[] = [];
  const transport = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      exchanges.push(
        `${init?.method ?? 'GET'} ${String(input)} ${new Headers(init?.headers).get('X-OpenStudio-Token')}`,
      );
      return fetch(input, init);
    },
    { preconnect: fetch.preconnect },
  );
  const store = createHttpStore(base, {
    fetch: transport,
    token: tokenHolder('expired', async () => {
      await (await transport(`${base}/`)).text();
      return 'still-wrong';
    }),
  });
  const result = store.list();
  await expect(result).rejects.toHaveProperty('constructor', StoreStoppedError);
  await expect(result).rejects.toBeInstanceOf(StoreUnavailableError);
  await expect(result).rejects.toHaveProperty(
    'message',
    'OpenStudio could not reconnect. Start it again, then reload the page.',
  );
  expect(exchanges).toEqual([
    `GET ${base}/_studio/v1/charts expired`,
    `GET ${base}/ null`,
    `GET ${base}/_studio/v1/charts still-wrong`,
  ]);
});

it('a refused connection is stopped with its original cause', async () => {
  // Closing a port allocated by Bun exercises a real refused connection without fixed ports.
  const server = await startServer(testApp().app, 0);
  const base = `http://127.0.0.1:${server.port}`;
  servers.push(server);
  await server.close();
  const store = createHttpStore(base, {
    fetch,
    token: tokenHolder('test-token', async () => null),
  });
  const result = store.list();
  await expect(result).rejects.toHaveProperty('constructor', StoreStoppedError);
  await expect(result).rejects.toBeInstanceOf(StoreUnavailableError);
  await expect(result).rejects.toHaveProperty(
    'message',
    'OpenStudio on this computer stopped. Start it again to save.',
  );
  await expect(result).rejects.toMatchObject({ cause: expect.any(Error) });
});

it.each(['missing', 'throws'])('an unusable token refresh (%s) is unavailable', async (refresh) => {
  const { base } = await connect();
  const cause = new Error('Refresh failed');
  const store = createHttpStore(base, {
    fetch,
    token: tokenHolder('wrong', async () => {
      if (refresh === 'throws') throw cause;
      return null;
    }),
  });
  const result = store.list();
  await expect(result).rejects.toHaveProperty('constructor', StoreUnavailableError);
  await expect(result).rejects.toHaveProperty(
    'message',
    'OpenStudio could not reconnect. Reload the page and try again.',
  );
  if (refresh === 'throws') await expect(result).rejects.toMatchObject({ cause });
});

it('missing delete and restore remain typed failures rather than null', async () => {
  const { store } = await connect();
  for (const operation of [() => store.delete('missing', 0), () => store.restore('missing')]) {
    const result = operation();
    await expect(result).rejects.toBeInstanceOf(ChartNotFoundError);
    await expect(result).rejects.toMatchObject({
      id: 'missing',
      message: 'There is no chart missing.',
    });
  }
});

it.each([
  ['html', 'OpenStudio could not read the response. Try again, or reload the page.'],
  ['unknown-code', 'OpenStudio could not complete the request. Try again, or reload the page.'],
])('an unreadable or unknown error response (%s) is unavailable', async (failure, message) => {
  // The transport is outside the application: a proxy may return a non-API failure body.
  const store = createHttpStore('http://127.0.0.1', {
    token: tokenHolder('token', async () => null),
    fetch: upstream({
      method: 'GET',
      url: 'http://127.0.0.1/_studio/v1/charts',
      respond: () =>
        new Response(
          failure === 'html'
            ? '<html>proxy failure</html>'
            : '{"error":{"code":"unknown","message":"failure"}}',
          { status: 502 },
        ),
    }).fetch,
  });
  const result = store.list();
  await expect(result).rejects.toHaveProperty('constructor', StoreUnavailableError);
  await expect(result).rejects.toHaveProperty('message', message);
});

it('derives a referenced theme and UTF-8 byte size from pretty project text over HTTP', async () => {
  const { store } = await connect({ now: () => 2000 });
  const fixture = chartFixture('themed', { title: '全年销售' });
  const project = parseProject(fixture.body);
  const body = JSON.stringify(
    JSON.parse(serializeProject({ ...project, theme: { ref: { id: 'custom', name: 'Custom' } } })),
    null,
    2,
  );
  const meta = await store.put({ ...fixture, body }, { expectedRevision: null });
  expect(meta).toEqual({
    ...deriveMeta('themed', body, null, 2000),
    revision: 1,
    themeId: 'custom',
    bytes: new TextEncoder().encode(body).length,
  });
  expect(await store.get('themed')).toEqual({ meta, body });
});

it.each(['stream', 'non-JSON'])(
  'an unreadable successful %s body is unavailable for every JSON operation',
  async (failure) => {
    const cause = new Error('Response stream interrupted.');
    const store = createHttpStore('http://127.0.0.1', {
      token: tokenHolder('token', async () => null),
      // A broken Response stream must reach the adapter intact: serving it over HTTP would
      // turn this into a failed connection and lose the exact cause object being asserted.
      fetch: upstream(
        ...[
          ['GET', '/charts'],
          ['GET', '/charts/chart-1'],
          ['GET', '/charts/chart-1/meta'],
          ['PUT', '/charts/chart-1'],
          ['POST', '/purge'],
        ].map(([method, path]) => ({
          method,
          url: `http://127.0.0.1/_studio/v1${path}`,
          respond: () =>
            new Response(
              failure === 'stream'
                ? new ReadableStream({
                    start(controller) {
                      controller.error(cause);
                    },
                  })
                : 'not JSON',
            ),
        })),
      ).fetch,
    });
    for (const operation of [
      () => store.list(),
      () => store.get('chart-1'),
      () => store.getMeta('chart-1'),
      () => store.put(chartFixture()),
      () => store.purge(0),
    ]) {
      const result = operation();
      await expect(result).rejects.toHaveProperty('constructor', StoreUnavailableError);
      await expect(result).rejects.toHaveProperty(
        'message',
        'OpenStudio could not read the response. Try again, or reload the page.',
      );
      await expect(result).rejects.toHaveProperty('cause.status', 200);
      await expect(result).rejects.toHaveProperty(
        'cause.body',
        failure === 'stream' ? null : 'not JSON',
      );
      if (failure === 'stream') await expect(result).rejects.toHaveProperty('cause.cause', cause);
      else await expect(result).rejects.toHaveProperty('cause.cause.constructor', SyntaxError);
    }
  },
);

it.each([null, { charts: null, misnamed: [] }, { charts: [], misnamed: null }])(
  'an invalid list shape %j is unavailable',
  async (page) => {
    const store = createHttpStore('http://127.0.0.1', {
      token: tokenHolder('token', async () => null),
      fetch: upstream({
        method: 'GET',
        url: 'http://127.0.0.1/_studio/v1/charts',
        respond: () => Response.json(page),
      }).fetch,
    });
    const result = store.list();
    await expect(result).rejects.toHaveProperty('constructor', StoreUnavailableError);
    await expect(result).rejects.toHaveProperty(
      'message',
      'OpenStudio could not read the chart list. Reload the page and try again.',
    );
    expect(store.folderProblems()).toEqual([]);
  },
);

it.each([400, 415, 500])(
  'a running server HTTP %d failure is unavailable without being stopped',
  async (status) => {
    const store = createHttpStore('http://127.0.0.1', {
      token: tokenHolder('token', async () => null),
      fetch: upstream({
        method: 'GET',
        url: 'http://127.0.0.1/_studio/v1/charts',
        respond: () =>
          Response.json(
            { error: { code: 'internal_error', message: 'Request failed.' } },
            { status },
          ),
      }).fetch,
    });
    const result = store.list();
    await expect(result).rejects.toHaveProperty('constructor', StoreUnavailableError);
    await expect(result).rejects.toHaveProperty(
      'message',
      'OpenStudio could not complete the request. Try again, or reload the page.',
    );
  },
);

wireUpstreams();
