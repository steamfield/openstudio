/** Local-mode HTTP security and asset contracts over real files and a real proxy. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { type AppOptions, createApp } from '../src/app';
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
    logger,
    ...overrides,
  };
  return { folder, assets, warnings, options, app: createApp(options) };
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
  for (const token of [undefined, '', 'wrong']) {
    const response = await request(app, '/_studio/v1/charts', {
      headers: token === undefined ? {} : { 'x-openstudio-token': token },
    });
    expect([response.status, await response.text()]).toEqual([403, '']);
  }
  const accepted = await request(app, '/_studio/v1/charts', {
    headers: { 'x-openstudio-token': 'folder-token' },
  });
  expect([accepted.status, await accepted.json()]).toEqual([
    404,
    {
      error: {
        code: 'not_found',
        message: 'Resource not found.',
        requestId: accepted.headers.get('x-request-id'),
      },
    },
  ]);
  const health = await request(app, '/_studio/v1/health');
  expect([health.status, await health.json()]).toEqual([200, { version: '1.2.3' }]);
});

test('non-GET studio requests require the exact Origin including port, and OPTIONS is refused everywhere', async () => {
  const { app, folder } = await fixture();
  const sentinel = join(folder, 'unchanged.studio.json');
  await writeFile(sentinel, 'original chart');
  for (const method of ['PUT', 'POST', 'DELETE', 'HEAD']) {
    for (const origin of [
      undefined,
      'https://evil.example',
      'http://127.0.0.1:6171',
      'https://127.0.0.1:6170',
    ]) {
      const headers = new Headers({ 'x-openstudio-token': 'folder-token' });
      if (origin !== undefined) headers.set('origin', origin);
      const response = await request(app, '/_studio/v1/charts/chart', { method, headers });
      expect([response.status, await response.text(), await readFile(sentinel, 'utf8')]).toEqual([
        403,
        '',
        'original chart',
      ]);
    }
  }
  const accepted = await request(app, '/_studio/v1/charts/chart', {
    method: 'PUT',
    headers: { origin: 'http://127.0.0.1:6170', 'x-openstudio-token': 'folder-token' },
  });
  expect(accepted.status).toBe(404);
  for (const path of ['/', '/some/path', '/_studio/v1/charts']) {
    const response = await request(app, path, { method: 'OPTIONS' });
    expect([response.status, await response.text()]).toEqual([405, '']);
  }
});

test('every response has the four security headers and no CORS permission, including refusals and errors', async () => {
  const { app } = await fixture();
  const responses = [
    await request(app, '/'),
    await request(app, '/app.js'),
    await request(app, '/missing.js'),
    await request(app, '/_studio/v1/health'),
    await request(app, '/_studio/v1/charts'),
    await request(app, '/', {}, 'evil.example'),
    await request(app, '/', {}, 'localhost:6170'),
    await request(app, '/', { method: 'OPTIONS' }),
  ];
  for (const response of responses) {
    expect(
      Object.fromEntries(
        [
          'x-content-type-options',
          'referrer-policy',
          'cross-origin-resource-policy',
          'content-security-policy',
          'access-control-allow-origin',
        ].map((key) => [key, response.headers.get(key)]),
      ),
    ).toEqual({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': "frame-ancestors 'none'",
      'access-control-allow-origin': null,
    });
  }
});

test('the editor HTML has exactly one escaped server tag, no-store, and the optional folder label', async () => {
  const folderLabel = `/Charts/"'<>&日本語$&`;
  const { app, assets } = await fixture({ folderLabel });
  // An existing injected tag must be replaced, rather than accumulated.
  await writeFile(
    join(assets, 'index.html'),
    '<html><head><meta name="openstudio-server" content="old"></head><body>Editor</body></html>',
  );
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

test('assets use the real root, serve file bytes and MIME, and refuse encoded traversal or any symlink component', async () => {
  const { app, folder, assets, options } = await fixture();
  const outside = join(folder, 'outside.txt');
  await writeFile(outside, 'private sentinel');
  await symlink(outside, join(assets, 'linked.txt'));
  await symlink(join(assets, 'app.js'), join(assets, 'internal-link.js'));
  await symlink(folder, join(assets, 'linked-dir'));
  await writeFile(join(assets, 'LICENSE'), 'extensionless asset');
  for (const path of [
    '/..%2Foutside.txt',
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
  const rooted = createApp({ ...options, assets: { dir: linkedRoot } });
  const response = await request(rooted, '/app.js');
  expect([response.status, response.headers.get('content-type'), await response.text()]).toEqual([
    200,
    'text/javascript; charset=utf-8',
    'export const editor = true;',
  ]);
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
  for (const path of ['/v1/notes', '/openapi.json']) {
    const proxied = await request(app, path);
    expect([proxied.status, await proxied.json()]).toEqual([
      200,
      { path, query: {}, method: 'GET', body: '' },
    ]);
  }
  const health = await request(app, '/_studio/v1/health');
  expect(await health.json()).toEqual({ version: '1.2.3' });
});

test('guard refusals log one warning per remote address without tokens or raw URLs', async () => {
  const { app, warnings } = await fixture();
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
