/** Covers local mode's Host, Origin and token guards, security headers and refusal logging. */
import { afterEach, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { Hono } from 'hono';
import { createLogger } from '../../src/logging';
import { startServer } from '../../src/server';
import { fixture, folders, request, servers } from './local-mode.test-support';

afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

test('Host allows the three loopback names on arbitrary ports and refuses lookalikes or a missing header', async () => {
  const { app } = await fixture();
  for (const host of [
    '127.0.0.1',
    'localhost',
    '[::1]',
    '127.0.0.1:1',
    'localhost:54321',
    '[::1]:65535',
  ]) {
    const response = await request(app, '/_studio/v1/health', {}, host);
    expect([response.status, await response.json()]).toEqual([200, { version: '1.2.3' }]);
  }
  for (const host of [
    'evil.example',
    '192.168.1.10',
    '127.0.0.1.evil.example',
    null,
    'localhost:65536',
    'localhost:abc',
    '127.1',
  ]) {
    const response = await request(app, '/_studio/v1/health', {}, host);
    expect([response.status, await response.text()]).toEqual([421, '']);
  }
});

test('page requests on localhost and IPv6 redirect with their port, path and query, while studio requests stay', async () => {
  const { app } = await fixture();
  for (const host of ['localhost:43210', '[::1]:43210']) {
    for (const path of ['/?q=one', '/some/path?q=two']) {
      const response = await request(app, path, {}, host);
      expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
        308,
        `http://127.0.0.1:43210${path}`,
        '',
      ]);
    }
    const response = await request(app, '/_studio/v1/health', {}, host);
    expect([response.status, response.headers.get('location'), await response.json()]).toEqual([
      200,
      null,
      { version: '1.2.3' },
    ]);
  }
});

test('studio routes require the exact token, except the public version health probe', async () => {
  const { app } = await fixture();
  for (const token of [undefined, '', 'wrong', 'folder-tokeX', 'folder-token-extra']) {
    const response = await request(app, '/_studio/v1/charts', {
      headers: token === undefined ? {} : { 'x-openstudio-token': token },
    });
    expect([response.status, await response.text()]).toEqual([403, '']);
  }
  const accepted = await request(app, '/_studio/v1/charts', {
    headers: { 'x-openstudio-token': 'folder-token' },
  });
  expect([accepted.status, await accepted.json()]).toEqual([200, { charts: [], misnamed: [] }]);
  const health = await request(app, '/_studio/v1/health');
  expect([health.status, await health.json()]).toEqual([200, { version: '1.2.3' }]);
});

test('non-GET studio requests require the exact Origin including port, and OPTIONS is refused everywhere', async () => {
  const store = createMemoryStore();
  const body = chartFixture().body;
  const { app } = await fixture({ store, now: () => 1000 });
  const paths = {
    PUT: '/_studio/v1/charts/chart-1',
    POST: '/_studio/v1/charts/chart-1/restore',
    DELETE: '/_studio/v1/charts/chart-1?at=1',
    HEAD: '/_studio/v1/charts/chart-1',
  };
  for (const [method, path] of Object.entries(paths)) {
    for (const [origin, token] of [
      [undefined, 'folder-token'],
      ['https://evil.example', 'folder-token'],
      ['http://127.0.0.1:6171', 'folder-token'],
      ['https://127.0.0.1:6170', 'folder-token'],
      ['http://127.0.0.1:6170', undefined],
    ]) {
      const headers = new Headers();
      if (origin !== undefined) headers.set('origin', origin);
      if (token !== undefined) headers.set('x-openstudio-token', token);
      const response = await request(app, path, {
        method,
        headers,
        body: method === 'HEAD' ? undefined : body,
      });
      expect([
        response.status,
        await response.text(),
        await store.list({ includeDeleted: true }),
      ]).toEqual([403, '', []]);
    }
  }
  const accepted = await request(app, '/_studio/v1/charts/chart-1', {
    method: 'PUT',
    body,
    headers: { origin: 'http://127.0.0.1:6170', 'x-openstudio-token': 'folder-token' },
  });
  const meta = { ...deriveMeta('chart-1', body, null, 1000), revision: 1 };
  expect([accepted.status, await accepted.json(), await store.get('chart-1')]).toEqual([
    200,
    meta,
    { meta, body },
  ]);
  for (const path of ['/', '/some/path', '/_studio/v1/charts']) {
    const response = await request(app, path, { method: 'OPTIONS' });
    expect([response.status, await response.text()]).toEqual([405, '']);
  }
});

async function unusedPort(): Promise<number> {
  const probe = createServer();
  try {
    await new Promise<void>((done, reject) => {
      probe.once('error', reject);
      probe.listen(0, '127.0.0.1', done);
    });
    const address = probe.address();
    if (address === null || typeof address === 'string') throw new Error('Expected a TCP port');
    return address.port;
  } finally {
    await new Promise<void>((done, reject) =>
      probe.close((error) => (error ? reject(error) : done())),
    );
  }
}

test('every response has security headers and no access-control or hop-by-hop headers', async () => {
  const { app } = await fixture();
  const upstream = new Hono().all('*', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Expose-Headers', 'x-secret');
    c.header('Connection', 'keep-alive, x-secret');
    c.header('Keep-Alive', 'timeout=5');
    c.header('x-secret', 'upstream-only');
    return c.req.path === '/' ? c.html('<html><head></head></html>') : c.text('asset');
  });
  const server = await startServer(upstream, 0);
  servers.push(server);
  const proxied = (await fixture({ assets: { devProxy: `http://127.0.0.1:${server.port}` } })).app;
  const failed = (await fixture({ assets: { devProxy: `http://127.0.0.1:${await unusedPort()}` } }))
    .app;
  const responses = [
    await request(app, '/'),
    await request(app, '/app.js'),
    await request(app, '/missing.js'),
    await request(app, '/_studio/v1/health'),
    await request(app, '/_studio/v1/charts'),
    await request(app, '/', {}, 'evil.example'),
    await request(app, '/', {}, 'localhost:6170'),
    await request(app, '/', { method: 'OPTIONS' }),
    await request(proxied, '/'),
    await request(proxied, '/asset.js'),
    await request(failed, '/'),
    await request(app, '/_studio/v1/charts/chart', {
      method: 'PUT',
      headers: { origin: 'https://evil.example', 'x-openstudio-token': 'folder-token' },
    }),
  ];
  expect(responses.map((response) => response.status)).toEqual([
    200, 200, 404, 200, 403, 421, 308, 405, 200, 200, 500, 403,
  ]);
  for (const response of responses) {
    const forbidden = [...response.headers.keys()].filter(
      (name) =>
        name.startsWith('access-control-') ||
        [
          'connection',
          'keep-alive',
          'te',
          'trailer',
          'transfer-encoding',
          'upgrade',
          'proxy-connection',
          'x-secret',
        ].includes(name),
    );
    expect(forbidden).toEqual([]);
    expect(
      Object.fromEntries(
        [
          'x-content-type-options',
          'referrer-policy',
          'cross-origin-resource-policy',
          'content-security-policy',
        ].map((key) => [key, response.headers.get(key)]),
      ),
    ).toEqual({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': "frame-ancestors 'none'",
    });
    await response.text();
  }
});

test('guard refusals log one warning per remote address without tokens or raw URLs', async () => {
  const warnings: unknown[] = [];
  const logger = createLogger('debug', {
    write: (line: string) => {
      warnings.push(JSON.parse(line));
    },
  });
  const { app } = await fixture({ logger });
  for (const remoteAddress of ['127.0.0.2', '127.0.0.2', '127.0.0.3']) {
    await app.request(
      'http://127.0.0.1/?token=secret',
      { headers: { host: 'evil.example' } },
      { remoteAddress },
    );
  }
  expect(warnings).toEqual(
    ['127.0.0.2', '127.0.0.3'].map((remoteAddress) => ({
      level: 'warn',
      time: expect.any(String),
      remoteAddress,
      status: 421,
      msg: 'local request refused',
    })),
  );
});

test('the refusal warning history clears at 1024 addresses so an old address warns again', async () => {
  const { app, warnings } = await fixture();
  const addresses = Array.from(
    { length: 1025 },
    (_, index) => `127.1.${Math.floor(index / 256)}.${index % 256}`,
  );
  for (const remoteAddress of [...addresses, addresses[0]]) {
    await app.request(
      'http://127.0.0.1/',
      { headers: { host: 'evil.example' } },
      { remoteAddress },
    );
  }
  expect(warnings).toEqual(
    [...addresses, addresses[0]].map((remoteAddress) => ({
      level: 'warn',
      time: expect.any(String),
      remoteAddress,
      status: 421,
      msg: 'local request refused',
    })),
  );
});
