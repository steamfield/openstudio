/** Covers local mode's dev proxy: forwarding, HTML injection and header stripping. */
import { afterEach, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { Hono } from 'hono';
import { startServer } from '../../src/server';
import { fixture, folders, readTag, request, servers } from './local-mode.test-support';

afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

test('dev proxy forwards paths, queries and bodies, injects HTML and strips upstream CORS', async () => {
  const upstream = new Hono();
  upstream.all('*', async (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    if (c.req.path === '/' || c.req.path === '/some/path')
      return c.html('<html><head></head><body>Vite</body></html>');
    return c.json({
      path: c.req.path,
      query: c.req.query(),
      method: c.req.method,
      body: await c.req.text(),
    });
  });
  const server = await startServer(upstream, 0);
  servers.push(server);
  const { app, folder } = await fixture({
    assets: { devProxy: `http://127.0.0.1:${server.port}` },
  });
  for (const path of ['/', '/some/path']) {
    const response = await request(app, path);
    expect([
      response.status,
      response.headers.get('cache-control'),
      response.headers.get('access-control-allow-origin'),
      readTag(await response.text()),
    ]).toEqual([200, 'no-store', null, { token: 'folder-token', folder, version: '1.2.3' }]);
  }
  const response = await request(app, '/echo?query=value', {
    method: 'POST',
    body: 'forwarded body',
  });
  expect([
    response.status,
    response.headers.get('access-control-allow-origin'),
    await response.json(),
  ]).toEqual([
    200,
    null,
    { path: '/echo', query: { query: 'value' }, method: 'POST', body: 'forwarded body' },
  ]);
  const charts = await request(app, '/_studio/v1/charts', {
    headers: { 'x-openstudio-token': 'folder-token' },
  });
  expect([charts.status, await charts.json()]).toEqual([200, { charts: [], misnamed: [] }]);
  const documented = await request(app, '/openapi.json');
  const direct = await request((await fixture()).app, '/openapi.json');
  expect([documented.status, await documented.json()]).toEqual([200, await direct.json()]);
  const health = await request(app, '/_studio/v1/health');
  expect(await health.json()).toEqual({ version: '1.2.3' });
});

test('the proxy strips credentials and nominated or standard hop-by-hop request headers', async () => {
  const upstream = new Hono().all('*', (c) => c.json([...c.req.raw.headers.keys()].sort()));
  const server = await startServer(upstream, 0);
  servers.push(server);
  const { app } = await fixture({ assets: { devProxy: `http://127.0.0.1:${server.port}` } });
  const response = await request(app, '/echo', {
    method: 'POST',
    body: 'body',
    headers: {
      'x-openstudio-token': 'secret',
      cookie: 'private=yes',
      'proxy-authorization': 'private',
      connection: 'keep-alive, x-private, X-Second, invalid header',
      'keep-alive': 'timeout=5',
      te: 'trailers',
      trailer: 'x-trailer',
      'transfer-encoding': 'chunked',
      upgrade: 'websocket',
      'proxy-connection': 'close',
      'x-private': 'private',
      'x-second': 'private',
      'x-visible': 'public',
      'content-type': 'text/plain',
    },
  });
  expect([response.status, await response.json()]).toEqual([
    200,
    [
      'accept',
      'accept-encoding',
      'connection',
      'content-length',
      'content-type',
      'host',
      'user-agent',
      'x-visible',
    ],
  ]);
});

test('the proxy decodes gzip non-HTML bytes and drops encoding, length and hop-by-hop response headers', async () => {
  const body = '{"asset":"decoded exactly once"}';
  const compressed = gzipSync(body);
  const upstream = new Hono().all(
    '*',
    () =>
      new Response(compressed, {
        headers: {
          'content-type': 'application/json',
          'content-encoding': 'gzip',
          'content-length': String(compressed.length),
          connection: 'keep-alive, x-upstream',
          'keep-alive': 'timeout=5',
          'x-upstream': 'private',
          te: 'trailers',
          trailer: 'x-trailer',
          'proxy-connection': 'close',
          upgrade: 'example',
        },
      }),
  );
  const server = await startServer(upstream, 0);
  servers.push(server);
  const { app } = await fixture({ assets: { devProxy: `http://127.0.0.1:${server.port}` } });
  const response = await request(app, '/asset.json');
  expect([response.status, await response.text()]).toEqual([200, body]);
  expect(
    [...response.headers.keys()].filter((name) =>
      [
        'content-encoding',
        'content-length',
        'connection',
        'keep-alive',
        'te',
        'trailer',
        'transfer-encoding',
        'upgrade',
        'proxy-connection',
        'x-upstream',
      ].includes(name),
    ),
  ).toEqual([]);
});
