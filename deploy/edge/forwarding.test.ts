/**
 * The router against a local origin on a loopback port: what reaches the origin, what the
 * visitor gets back, and what is refused before anything is sent. The ASSETS binding is
 * Cloudflare's, so it is faked; the origin is a real HTTP server.
 */
import { afterAll, beforeEach, expect, spyOn, test } from 'bun:test';
import router, { type RouterEnv } from './router';

interface Received {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

const received: Received[] = [];
const SECRET = 'forwarding-test-secret';
const VISITOR = '203.0.113.7';

/** Headers the HTTP client adds on its own, left out so the rest can be compared whole. */
const TRANSPORT_HEADERS = [
  'accept',
  'accept-encoding',
  'cache-control',
  'connection',
  'content-length',
  'host',
  'pragma',
  'user-agent',
];

const origin = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    const headers = Object.fromEntries(request.headers);
    for (const name of TRANSPORT_HEADERS) delete headers[name];
    received.push({
      method: request.method,
      path: `${url.pathname}${url.search}`,
      headers,
      body: await request.text(),
    });
    return originAnswer(url.pathname);
  },
});
const ORIGIN = `http://127.0.0.1:${origin.port}`;

function originAnswer(pathname: string): Response {
  if (pathname === '/sign-in') {
    const headers = new Headers({ Location: '/app/' });
    headers.append('Set-Cookie', '__Host-session=abc; Path=/; Secure; HttpOnly');
    headers.append('Set-Cookie', 'openstudio-hint=1; Path=/; Secure');
    return new Response(null, { status: 303, headers });
  }
  if (pathname === '/_studio/v1/limited')
    return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
  if (pathname === '/_pages/fonts/body.woff2')
    return new Response('font', {
      headers: {
        'Cache-Control': 'public, max-age=86400',
        'Content-Security-Policy': "default-src 'none'",
      },
    });
  if (pathname === '/_studio/v1/events') {
    // One event, then the stream stays open the way the events stream does.
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: hello\n\n'));
      },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  }
  return new Response(`origin ${pathname}`, { headers: { 'Cache-Control': 'public, max-age=60' } });
}

/** A port nothing listens on: a server is started to claim one, then stopped. */
const closedPort = (() => {
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
  const { port } = server;
  server.stop(true);
  return port;
})();

afterAll(() => origin.stop(true));
beforeEach(() => {
  received.length = 0;
});

function deploy(settings: Partial<RouterEnv> = {}): RouterEnv {
  return {
    ASSETS: { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) },
    OPENSTUDIO_ORIGIN: ORIGIN,
    OPENSTUDIO_ORIGIN_SECRET: SECRET,
    ...settings,
  };
}

function visit(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (!headers.has('CF-Connecting-IP')) headers.set('CF-Connecting-IP', VISITOR);
  return new Request(`https://studio.steamfield.io${path}`, { ...init, headers });
}

async function answer(response: Response) {
  return {
    status: response.status,
    cache: response.headers.get('Cache-Control'),
    body: await response.text(),
  };
}

test('paths outside the server list are static assets and never reach the origin', async () => {
  const paths = [
    '/',
    '/docs/',
    '/app/',
    '/_studio',
    '/_studiox/me',
    '/mcp/',
    '/sign-in-help',
    '/request',
    '/P/abc',
    '//127.0.0.1/_studio/v1/me',
  ];
  const answers = [];
  for (const path of paths) answers.push(await answer(await router.fetch(visit(path), deploy())));

  expect(answers).toEqual(
    paths.map((path) => ({ status: 200, cache: null, body: `asset ${path}` })),
  );
  expect(received).toEqual([]);
});

test('a server request reaches the origin intact, with the secret and the visitor address in place of spoofed copies', async () => {
  const response = await router.fetch(
    visit('/_studio/v1/charts/c1?revision=3', {
      method: 'PUT',
      body: '{"title":"Rents"}',
      headers: {
        'Content-Type': 'application/json',
        Cookie: '__Host-session=abc',
        Origin: 'https://studio.steamfield.io',
        'X-OpenStudio-Token': 'csrf-value',
        'X-OpenStudio-Origin': 'guessed-secret',
        'X-OpenStudio-Client-IP': '198.51.100.1',
        'X-Forwarded-For': '198.51.100.2',
        'X-Real-IP': '198.51.100.3',
        Forwarded: 'for=198.51.100.4',
      },
    }),
    deploy(),
  );

  expect(await answer(response)).toEqual({
    status: 200,
    cache: 'no-store',
    body: 'origin /_studio/v1/charts/c1',
  });
  expect(received).toEqual([
    {
      method: 'PUT',
      path: '/_studio/v1/charts/c1?revision=3',
      headers: {
        'content-type': 'application/json',
        cookie: '__Host-session=abc',
        origin: 'https://studio.steamfield.io',
        'x-openstudio-token': 'csrf-value',
        'x-openstudio-origin': SECRET,
        'x-openstudio-client-ip': VISITOR,
      },
      body: '{"title":"Rents"}',
    },
  ]);
});

test('a path with a doubled slash stays on the configured origin', async () => {
  const response = await router.fetch(visit('/_studio//evil.example/x?y=1'), deploy());

  expect(response.status).toBe(200);
  expect(received.map(({ method, path }) => ({ method, path }))).toEqual([
    { method: 'GET', path: '/_studio//evil.example/x?y=1' },
  ]);
});

test('an origin redirect goes back to the browser with every cookie, unfollowed', async () => {
  const response = await router.fetch(
    visit('/sign-in', { method: 'POST', body: 'email=a%40b.org' }),
    deploy(),
  );

  expect({
    status: response.status,
    location: response.headers.get('Location'),
    cookies: response.headers.getSetCookie(),
    cache: response.headers.get('Cache-Control'),
  }).toEqual({
    status: 303,
    location: '/app/',
    cookies: ['__Host-session=abc; Path=/; Secure; HttpOnly', 'openstudio-hint=1; Path=/; Secure'],
    cache: 'no-store',
  });
  expect(received.map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /sign-in']);
});

test('an origin 429 reaches the visitor as a 429 and is not cached', async () => {
  const response = await router.fetch(visit('/_studio/v1/limited'), deploy());

  expect({
    status: response.status,
    retry: response.headers.get('Retry-After'),
    cache: response.headers.get('Cache-Control'),
  }).toEqual({ status: 429, retry: '60', cache: 'no-store' });
});

test('public server files keep their cache and security headers', async () => {
  const response = await router.fetch(visit('/_pages/fonts/body.woff2'), deploy());

  expect({
    ...(await answer(response)),
    policy: response.headers.get('Content-Security-Policy'),
  }).toEqual({
    status: 200,
    cache: 'public, max-age=86400',
    body: 'font',
    policy: "default-src 'none'",
  });
});

test('the events stream passes its first event through while it stays open', async () => {
  const response = await router.fetch(visit('/_studio/v1/events'), deploy());
  const reader = response.body!.getReader();
  const first = await reader.read();
  await reader.cancel();

  expect({
    type: response.headers.get('Content-Type'),
    first: new TextDecoder().decode(first.value),
  }).toEqual({ type: 'text/event-stream', first: 'data: hello\n\n' });
});

test('an origin that cannot be reached is a 503 that names nothing and is not cached', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const response = await router.fetch(
      visit('/_studio/v1/me'),
      deploy({ OPENSTUDIO_ORIGIN: `http://127.0.0.1:${closedPort}` }),
    );

    expect(await answer(response)).toEqual({ status: 503, cache: 'no-store', body: '' });
    expect(log.mock.calls).toEqual([
      ['OpenStudio origin request failed', expect.stringMatching(/^[A-Za-z]+$/)],
    ]);
  } finally {
    log.mockRestore();
  }
});

test('a request without a usable visitor address is refused before it reaches the origin', async () => {
  const missing = new Request('https://studio.steamfield.io/_studio/v1/me');
  const malformed = visit('/_studio/v1/me', { headers: { 'CF-Connecting-IP': 'evil host' } });

  expect([
    await answer(await router.fetch(missing, deploy())),
    await answer(await router.fetch(malformed, deploy())),
  ]).toEqual([
    { status: 400, cache: 'no-store', body: '' },
    { status: 400, cache: 'no-store', body: '' },
  ]);
  expect(received).toEqual([]);
});

const UNUSABLE_SETTINGS: [string, Partial<RouterEnv>][] = [
  ['no origin or secret', { OPENSTUDIO_ORIGIN: undefined, OPENSTUDIO_ORIGIN_SECRET: undefined }],
  ['no secret', { OPENSTUDIO_ORIGIN_SECRET: undefined }],
  ['an empty secret', { OPENSTUDIO_ORIGIN_SECRET: '' }],
  ['a secret that would split a header', { OPENSTUDIO_ORIGIN_SECRET: 'a\r\nX-Evil: 1' }],
  ['an origin that is not a URL', { OPENSTUDIO_ORIGIN: 'origin.steamfield.io' }],
  ['plain HTTP to a public host', { OPENSTUDIO_ORIGIN: 'http://origin.steamfield.io' }],
  ['an origin with a path', { OPENSTUDIO_ORIGIN: `${ORIGIN}/base` }],
  ['an origin with a query', { OPENSTUDIO_ORIGIN: `${ORIGIN}/?to=x` }],
  ['an origin with credentials', { OPENSTUDIO_ORIGIN: `http://user:pw@127.0.0.1:${origin.port}` }],
  ['a protocol-relative origin', { OPENSTUDIO_ORIGIN: `//127.0.0.1:${origin.port}` }],
];

for (const [name, settings] of UNUSABLE_SETTINGS) {
  test(`a deploy with ${name} refuses server paths and still serves the site`, async () => {
    const env = deploy(settings);
    const server = await answer(await router.fetch(visit('/_studio/v1/me'), env));
    const site = await answer(await router.fetch(visit('/docs/'), env));

    expect({ server, site }).toEqual({
      server: { status: 503, cache: 'no-store', body: '' },
      site: { status: 200, cache: null, body: 'asset /docs/' },
    });
    expect(received).toEqual([]);
  });
}
