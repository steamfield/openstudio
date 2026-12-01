import { afterEach, describe, expect, it } from 'bun:test';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StoreUnavailableError } from '@openstudio/library/errors';
import { createHttpStore } from '@openstudio/library/http-store';
import { readServerTag } from '@openstudio/library/location';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { type RunningServer, startServer } from '../../src/server';
import { testApp } from '../helpers/app';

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
    store: createHttpStore(base, { fetch, token: 'test-token', reloadToken: async () => null }),
  };
}

describe('HTTP store over a real socket and memory-backed createApp', () => {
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
    token: 'expired',
    reloadToken: async () => {
      const html = await (await transport(new URL('./', `${base}/`))).text();
      return (
        readServerTag(html.match(/<meta name="openstudio-server" content="([^"]*)">/)?.[1] ?? null)
          ?.token ?? null
      );
    },
  });
  const meta = await store.put(chartFixture());
  expect(await store.get(meta.id)).toEqual({ meta, body: chartFixture().body });
  expect(requests).toEqual([
    [`${base}/_studio/v1/charts/chart-1`, 'expired'],
    [`${base}/`, null],
    [`${base}/_studio/v1/charts/chart-1`, 'test-token'],
    [`${base}/_studio/v1/charts/chart-1`, 'test-token'],
  ]);
});

it('a second 403 is unavailable and does not refresh or retry again', async () => {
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
    token: 'expired',
    reloadToken: async () => {
      await (await transport(`${base}/`)).text();
      return 'still-wrong';
    },
  });
  await expect(store.list()).rejects.toBeInstanceOf(StoreUnavailableError);
  expect(exchanges).toEqual([
    `GET ${base}/_studio/v1/charts expired`,
    `GET ${base}/ null`,
    `GET ${base}/_studio/v1/charts still-wrong`,
  ]);
});

it('a refused connection is unavailable with its original cause', async () => {
  // Closing a port allocated by Bun exercises a real refused connection without fixed ports.
  const server = await startServer(testApp().app, 0);
  const base = `http://127.0.0.1:${server.port}`;
  servers.push(server);
  await server.close();
  const store = createHttpStore(base, {
    fetch,
    token: 'test-token',
    reloadToken: async () => null,
  });
  const result = store.list();
  await expect(result).rejects.toBeInstanceOf(StoreUnavailableError);
  await expect(result).rejects.toMatchObject({ cause: expect.any(Error) });
});

it.each(['missing', 'throws'])('an unusable token refresh (%s) is unavailable', async (refresh) => {
  const { base } = await connect();
  const cause = new Error('Refresh failed');
  const store = createHttpStore(base, {
    fetch,
    token: 'wrong',
    reloadToken: async () => {
      if (refresh === 'throws') throw cause;
      return null;
    },
  });
  const result = store.list();
  await expect(result).rejects.toBeInstanceOf(StoreUnavailableError);
  if (refresh === 'throws') await expect(result).rejects.toMatchObject({ cause });
});

it('missing delete and restore remain typed failures rather than null', async () => {
  const { store } = await connect();
  for (const operation of [() => store.delete('missing', 0), () => store.restore('missing')]) {
    const result = operation();
    await expect(result).rejects.toBeInstanceOf(ChartNotFoundError);
    await expect(result).rejects.toMatchObject({
      id: 'missing',
      message: 'There is no chart missing in this browser.',
    });
  }
});

it.each([
  'html',
  'unknown-code',
])('an unreadable or unknown error response (%s) is unavailable', async (failure) => {
  // The transport is outside the application: a proxy may return a non-API failure body.
  const store = createHttpStore('http://127.0.0.1', {
    token: 'token',
    reloadToken: async () => null,
    fetch: Object.assign(
      async () =>
        new Response(
          failure === 'html'
            ? '<html>proxy failure</html>'
            : '{"error":{"code":"unknown","message":"failure"}}',
          { status: 502 },
        ),
      { preconnect: fetch.preconnect },
    ),
  });
  await expect(store.list()).rejects.toBeInstanceOf(StoreUnavailableError);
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
