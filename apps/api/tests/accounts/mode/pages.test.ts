/** Checks setup routing, per-session editor metadata and sliding cookies through createApp. */

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ServerTag } from '@openstudio/library/location';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { type AppOptions, createApp } from '../../../src/app';
import { serverTagHtml } from '../../../src/assets';
import { ErrorEnvelope } from '../../../src/errors';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { tempFolder } from '../../helpers/temp-folder';
import { upstream } from '../../helpers/upstream';
import { wireUpstreams } from '../../helpers/upstream.test-support';

const deps = accountsDeps();
const html = '<!doctype html><head><title>Editor</title></head><body>Editor</body>';
const options: AppOptions = {
  mode: 'accounts',
  accounts: deps,
  site: deps.site,
  token: 'unused',
  folder: '/private/folder',
  folderLabel: 'ignored',
  version: 'test-version',
  store: createMemoryStore(),
  assets: { embedded: new Map([['/index.html', new TextEncoder().encode(html)]]) },
  logger: createLogger('silent'),
};
const app = createApp(options);
let ada: Browser;
let bea: Browser;
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  ada = await signIn(deps, 'ada@example.org');
  bea = await signIn(deps, 'bea@example.org');
});
afterAll(() => deps.db.close());

/** Uses the canonical public Host while preserving the caller's cookies. */
function request(target: ReturnType<typeof createApp>, path: string, cookie?: string) {
  return target.request(`${deps.site.origin}${path}`, {
    headers: { host: deps.site.host, 'x-request-id': 'pages-test', ...(cookie ? { cookie } : {}) },
  });
}

test.each(['embedded', 'dir', 'devProxy'])(
  '%s editor pages carry each member session CSRF and the public host',
  async (source) => {
    const folder = tempFolder('accounts-assets-');
    const proxy =
      source === 'devProxy'
        ? upstream({
            method: 'GET',
            url: '/',
            respond: () => new Response(html, { headers: { 'content-type': 'text/html' } }),
          }).listen()
        : undefined;
    try {
      await writeFile(join(folder, 'index.html'), html);
      let assets = options.assets;
      if (source === 'dir') assets = { dir: folder };
      if (proxy) assets = { devProxy: proxy.url.origin };
      const target = createApp({ ...options, assets });
      for (const browser of [ada, bea]) {
        const response = await request(target, '/', browser.cookie);
        const tag: ServerTag = {
          token: browser.csrf,
          folder: deps.site.host,
          version: 'test-version',
          mode: 'accounts',
          memberId: browser.member.id,
        };
        expect([
          response.status,
          response.headers.get('cache-control'),
          await response.text(),
        ]).toEqual([200, 'no-store', html.replace('</head>', `${serverTagHtml(tag)}</head>`)]);
      }
      expect(ada.csrf === bea.csrf).toBe(false);
    } finally {
      proxy?.stop(true);
    }
  },
);

test('unauthenticated editor redirects to sign-in', async () => {
  const response = await request(app, '/');
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
});

test('after setup the setup page redirects to sign-in', async () => {
  const response = await request(app, '/setup', ada.cookie);
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
});

test.each(['/sign-in', '/invite/unknown', '/reset/unknown'])(
  '%s passes without a session and never serves editor metadata',
  async (path) => {
    const response = await request(app, path);
    const html = await response.text();
    expect({
      status: response.status,
      type: response.headers.get('content-type'),
      cache: response.headers.get('cache-control'),
      page: /<form method="post"|This (invite|reset) link can(&#39;|')t be used/.test(html),
      tagged: html.includes('openstudio-server'),
    }).toEqual({
      status: path === '/sign-in' ? 200 : 410,
      type: 'text/html; charset=UTF-8',
      cache: 'no-store',
      page: true,
      tagged: false,
    });
  },
);

test('a sliding session returns both refreshed cookies to the browser', async () => {
  const browser = await signIn(deps, ada.member.email);
  deps.db
    .prepare('UPDATE session SET expiresAt = ?, updatedAt = ? WHERE id = ?')
    .run(
      new Date(Date.now() + 60_000).toISOString(),
      new Date(Date.now() - 2 * 86400_000).toISOString(),
      browser.sessionId,
    );
  const response = await request(app, '/', browser.cookie.split('; ')[0]);
  const cookies = response.headers.getSetCookie();
  expect([
    response.status,
    cookies.map((cookie) =>
      cookie.split('; ').map((part, index) => (index === 0 ? part.split('=')[0] : part)),
    ),
  ]).toEqual([
    200,
    [
      [
        '__Host-openstudio_session',
        'Max-Age=2592000',
        'Path=/',
        'HttpOnly',
        'Secure',
        'SameSite=Strict',
      ],
      [
        '__Host-openstudio_session_data',
        'Max-Age=300',
        'Path=/',
        'HttpOnly',
        'Secure',
        'SameSite=Strict',
      ],
    ],
  ]);
  const refreshed = await deps.sessions.resolve(
    new Headers({ cookie: cookies.map((value) => value.split(';')[0]).join('; ') }),
  );
  expect(
    refreshed && { member: refreshed.member, sessionId: refreshed.sessionId, csrf: refreshed.csrf },
  ).toEqual({
    member: ada.member,
    sessionId: browser.sessionId,
    csrf: browser.csrf,
  });
});

test('before setup studio and MCP require setup, pages redirect, and health stays available', async () => {
  const fresh = accountsDeps();
  try {
    const target = createApp({ ...options, accounts: fresh });
    for (const path of ['/_studio', '/_studio/v1/charts', '/mcp']) {
      const response = await request(target, path);
      expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
        503,
        {
          error: {
            code: 'setup_required',
            message: 'This server needs setting up. Open it in a browser.',
            requestId: 'pages-test',
          },
        },
      ]);
    }
    for (const path of ['/', '/charts/x', '/sign-in']) {
      const response = await request(target, path);
      expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
        303,
        '/setup',
        '',
      ]);
    }
    const setup = await request(target, '/setup');
    const setupHtml = await setup.text();
    expect([
      setup.status,
      setupHtml.includes('<form method="post" action="/setup">'),
      setupHtml.includes('openstudio-server'),
    ]).toEqual([200, true, false]);
    const before = await request(target, '/_studio/v1/health');
    await setUp(fresh);
    const after = await request(target, '/_studio/v1/health');
    expect([before.status, await before.json(), after.status, await after.json()]).toEqual([
      200,
      { version: 'test-version' },
      200,
      { version: 'test-version' },
    ]);
  } finally {
    fresh.db.close();
  }
});

test.each([
  ['HEAD', '/_studio/v1/charts', 503],
  ['POST', '/mcp', 503],
  ['GET', '/assets/app.js', 303],
  ['GET', '/unknown/path', 303],
])('before setup %s %s follows setup policy', async (method, path, status) => {
  const fresh = accountsDeps();
  try {
    const target = createApp({ ...options, accounts: fresh });
    const response = await target.request(`${fresh.site.origin}${path}`, {
      method,
      headers: {
        host: fresh.site.host,
        origin: fresh.site.origin,
        'x-request-id': 'setup-row',
        'content-type': 'application/json',
      },
      ...(method === 'POST' ? { body: '{}' } : {}),
    });
    const body =
      method === 'HEAD' || status === 303
        ? await response.text()
        : ErrorEnvelope.parse(await response.json());
    const expectedBody: string | ErrorEnvelope =
      method === 'HEAD' || status === 303
        ? ''
        : {
            error: {
              code: 'setup_required',
              message: 'This server needs setting up. Open it in a browser.',
              requestId: 'setup-row',
            },
          };
    expect([response.status, response.headers.get('location'), body]).toEqual([
      status,
      status === 303 ? '/setup' : null,
      expectedBody,
    ]);
  } finally {
    fresh.db.close();
  }
});

test('accounts proxy POST keeps its context session after body limiting and returns 404', async () => {
  const records: Record<string, unknown>[] = [];
  const network = upstream();
  const proxy = network.listen();
  try {
    const target = createApp({
      ...options,
      assets: { devProxy: proxy.url.origin },
      logger: createLogger('info', {
        write: (line: string) => {
          records.push(JSON.parse(line));
        },
      }),
    });
    const response = await target.request(`${deps.site.origin}/charts/x`, {
      method: 'POST',
      headers: { host: deps.site.host, cookie: ada.cookie, 'x-request-id': 'proxy-post' },
      body: 'no content length header',
    });
    expect([
      response.status,
      ErrorEnvelope.parse(await response.json()),
      (await network.sent()).map(({ method }) => method),
      records.filter((record) => record.level === 'error'),
    ]).toEqual([
      404,
      { error: { code: 'not_found', message: 'Resource not found.', requestId: 'proxy-post' } },
      [],
      [],
    ]);
  } finally {
    proxy.stop(true);
  }
});

wireUpstreams();
