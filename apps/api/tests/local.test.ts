/** Local-mode HTTP security and asset contracts over real files and a real proxy. */
import { afterEach, expect, test } from 'bun:test';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { Hono } from 'hono';
import { type AppOptions, createApp } from '../src/app';
import type { AssetSource } from '../src/assets';
import { createLogger } from '../src/logging';
import { type RunningServer, startServer } from '../src/server';
import { readOrCreateToken } from '../src/token';

const folders: string[] = [];
const servers: RunningServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

async function fixture(overrides: Partial<AppOptions> = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-http-'));
  folders.push(folder);
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(
    join(assets, 'index.html'),
    '<html><head><title>Editor</title></head><body>Editor</body></html>',
  );
  await writeFile(join(assets, 'app.js'), 'export const editor = true;');
  const warnings: unknown[] = [];
  const logger = createLogger('warn', {
    write: (line: string) => {
      warnings.push(JSON.parse(line));
    },
  });
  const options: AppOptions = {
    mode: 'local',
    folder,
    token: 'folder-token',
    version: '1.2.3',
    assets: { dir: assets },
    store: createMemoryStore(),
    logger,
    ...overrides,
  };
  return { folder, assets, warnings, options, app: createApp(options) };
}

async function assetSource(dir: string, source: 'dir' | 'embedded'): Promise<AssetSource> {
  if (source === 'dir') return { dir };
  const embedded = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isFile()) embedded.set(`/${entry.name}`, await readFile(join(dir, entry.name)));
  }
  return { embedded };
}

function request(
  app: ReturnType<typeof createApp>,
  path: string,
  init: RequestInit = {},
  host: string | null = '127.0.0.1:6170',
) {
  const headers = new Headers(init.headers);
  if (host !== null) headers.set('host', host);
  return app.request(`http://127.0.0.1:6170${path}`, { ...init, headers });
}

function readTag(html: string) {
  const matches = [...html.matchAll(/<meta name="openstudio-server" content="([^"]*)">/g)];
  expect(matches.map((match) => match[0])).toHaveLength(1);
  const content = matches[0]?.[1] ?? '';
  const entities: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
  };
  return JSON.parse(
    content.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => entities[entity] ?? entity),
  );
}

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

test.each([
  'dir',
  'embedded',
] as const)('%s: the editor HTML has exactly one escaped server tag, no-store, and the optional folder label', async (source) => {
  const folderLabel = `/Charts/"'<>&日本語$&`;
  const { assets, options } = await fixture({ folderLabel });
  // An existing injected tag must be replaced, rather than accumulated.
  await writeFile(
    join(assets, 'index.html'),
    '<html><head><meta name="openstudio-server" content="old"><META NAME=openstudio-server content=y></head><body>Editor</body></html>',
  );
  const app = createApp({ ...options, assets: await assetSource(assets, source) });
  for (const path of ['/', '/some/path', '/index.html']) {
    const response = await request(app, path);
    const html = await response.text();
    expect([response.status, response.headers.get('cache-control'), readTag(html)]).toEqual([
      200,
      'no-store',
      { token: 'folder-token', folder: folderLabel, version: '1.2.3' },
    ]);
    expect(html).toBe(
      '<html><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;folder-token&quot;,&quot;folder&quot;:&quot;/Charts/\\&quot;&#39;&lt;&gt;&amp;日本語$&amp;&quot;,&quot;version&quot;:&quot;1.2.3&quot;}"></head><body>Editor</body></html>',
    );
  }
});

test.each([
  'dir',
  'embedded',
] as const)('%s: assets serve file bytes and MIME, and refuse encoded traversal or any symlink component', async (source) => {
  const { folder, assets, options } = await fixture();
  const outside = join(folder, 'outside.txt');
  await writeFile(outside, 'private sentinel');
  await symlink(outside, join(assets, 'linked.txt'));
  await symlink(join(assets, 'app.js'), join(assets, 'internal-link.js'));
  await symlink(folder, join(assets, 'linked-dir'));
  await writeFile(join(assets, 'LICENSE'), 'extensionless asset');
  const selected = await assetSource(assets, source);
  if ('embedded' in selected) {
    // Even a map carrying a traversal key must not make that path reachable.
    selected.embedded = new Map([
      ...selected.embedded,
      ['/../outside.txt', new TextEncoder().encode('private sentinel')],
    ]);
  }
  const app = createApp({ ...options, assets: selected });
  for (const path of [
    '/..%2Foutside.txt',
    '/%252e%252e%252foutside.txt',
    '/..%5Coutside.txt',
    '/outside.txt%00.js',
    '/%2e%2e/outside.txt',
    '/%2e%2e%2foutside.txt',
    '/linked-dir%2foutside.txt',
    '/linked.txt',
    '/internal-link.js',
    '/linked-dir/outside.txt',
    '/bad%ZZ.js',
  ]) {
    const response = await request(app, path);
    expect([response.status, await readFile(outside, 'utf8')]).toEqual([404, 'private sentinel']);
    expect(await response.text()).not.toContain('private sentinel');
  }
  const linkedRoot = join(folder, 'asset-root');
  await symlink(assets, linkedRoot);
  const rooted = createApp({ ...options, assets: await assetSource(linkedRoot, source) });
  for (const path of ['/app.js', '//app.js', '/app.js/']) {
    const response = await request(rooted, path);
    expect([response.status, response.headers.get('content-type'), await response.text()]).toEqual([
      200,
      'text/javascript; charset=utf-8',
      'export const editor = true;',
    ]);
  }
  const extensionless = await request(app, '/LICENSE');
  expect([extensionless.status, await extensionless.text()]).toEqual([200, 'extensionless asset']);
});

test('the token is owner-only and persists across two apps for the same real folder', async () => {
  const { folder, options } = await fixture();
  const token = await readOrCreateToken(await realpath(folder));
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  expect((await stat(join(folder, '.openstudio/token'))).mode & 0o777).toBe(0o600);
  expect(await readFile(join(folder, '.openstudio/token'), 'utf8')).toBe(token);
  for (let instance = 0; instance < 2; instance++) {
    const persisted = await readOrCreateToken(folder);
    const response = await request(createApp({ ...options, token: persisted }), '/');
    expect(readTag(await response.text())).toEqual({ token, folder, version: '1.2.3' });
  }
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

test.each([
  ['empty', '', 0o600],
  ['invalid', 'not-a-token', 0o600],
  ['newline-terminated', `${'a'.repeat(64)}\n`, 0o600],
  ['overly permissive', 'b'.repeat(64), 0o644],
])('repairs a %s token file while retaining valid trimmed hex tokens', async (_, text, mode) => {
  const { folder } = await fixture();
  await mkdir(join(folder, '.openstudio'));
  const path = join(folder, '.openstudio/token');
  await writeFile(path, text, { mode });
  const token = await readOrCreateToken(folder);
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  const valid = /^[a-f0-9]{64}$/.test(text.trim());
  if (valid) expect(token).toBe(text.trim());
  expect(await readFile(path, 'utf8')).toBe(valid ? text : token);
  expect((await stat(path)).mode & 0o777).toBe(0o600);
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['token']);
  expect(await readOrCreateToken(folder)).toBe(token);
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
