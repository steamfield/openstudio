/** Exercise the optional router against a local HTTP origin, including redirect and stream handling. */
import { expect } from '@playwright/test';
import { ORIGIN, test } from './routes.test-support';

/** Every server path wrangler.jsonc runs the Worker for, once each, as the server serves it. */
const SERVER_REQUESTS = [
  ['GET', '/_studio/v1/me'],
  ['POST', '/mcp'],
  ['GET', '/setup'],
  ['GET', '/sign-in/accept?step=2'],
  ['POST', '/sign-out'],
  ['GET', '/_pages/fonts/body.woff2'],
  ['GET', '/invite/inv-token'],
  ['GET', '/reset/reset-token'],
  ['GET', '/request-access'],
  ['POST', '/request/req-token'],
  ['GET', '/p/chart-id/'],
] as const;

test('every server path runs the Worker and reaches the origin unchanged', async ({
  deploy,
  origin,
}) => {
  const statuses = [];
  for (const [method, path] of SERVER_REQUESTS) {
    const response = await deploy.fetch(path, { method, maxRedirects: 0 });
    statuses.push(`${method} ${path} ${response.status()}`);
  }

  expect(statuses).toEqual(SERVER_REQUESTS.map(([method, path]) => `${method} ${path} 200`));
  expect((await origin.requests()).map(({ method, path }) => `${method} ${path}`)).toEqual(
    SERVER_REQUESTS.map(([method, path]) => `${method} ${path}`),
  );
});

test('a write reaches the origin with its body, session and CSRF token, and the Worker’s own secret and address in place of spoofed ones', async ({
  deploy,
  origin,
}) => {
  const response = await deploy.put('/_studio/v1/charts/c1?revision=3', {
    data: '{"title":"Rents"}',
    headers: {
      'Content-Type': 'application/json',
      Cookie: '__Host-session=abc',
      Origin: ORIGIN,
      'X-OpenStudio-Token': 'csrf-value',
      'X-OpenStudio-Origin': 'guessed-secret',
      'X-OpenStudio-Client-IP': '198.51.100.1',
      'X-Forwarded-For': '198.51.100.2',
      'X-Real-IP': '198.51.100.3',
    },
  });

  expect({
    status: response.status(),
    cache: response.headers()['cache-control'],
    body: await response.text(),
  }).toEqual({
    status: 200,
    cache: 'no-store',
    body: 'origin /_studio/v1/charts/c1?revision=3',
  });
  const [received, ...others] = await origin.requests();
  expect(others).toEqual([]);
  const { headers } = received!;
  expect({
    method: received?.method,
    path: received?.path,
    body: received?.body,
    contentType: headers['content-type'],
    cookie: headers.cookie,
    origin: headers.origin,
    token: headers['x-openstudio-token'],
    secret: headers['x-openstudio-origin'],
    // wrangler dev sets CF-Connecting-IP to the loopback peer, as Cloudflare sets the visitor's.
    address: headers['x-openstudio-client-ip'],
    forwarded: [headers['x-forwarded-for'], headers['x-real-ip'], headers.forwarded],
  }).toEqual({
    method: 'PUT',
    path: '/_studio/v1/charts/c1?revision=3',
    body: '{"title":"Rents"}',
    contentType: 'application/json',
    cookie: '__Host-session=abc',
    origin: ORIGIN,
    token: 'csrf-value',
    secret: origin.secret,
    address: '127.0.0.1',
    forwarded: [undefined, undefined, undefined],
  });
});

test('static pages and unknown paths are served without reaching the origin', async ({
  deploy,
  origin,
}) => {
  const paths = ['/', '/docs/', '/app/', '/no-such-page/', '/_studio', '/mcp/', '/requests/x'];
  const statuses = [];
  for (const path of paths) {
    statuses.push(`${path} ${(await deploy.get(path, { maxRedirects: 0 })).status()}`);
  }

  expect(statuses).toEqual([
    '/ 200',
    '/docs/ 200',
    '/app/ 200',
    '/no-such-page/ 404',
    '/_studio 404',
    '/mcp/ 404',
    '/requests/x 404',
  ]);
  expect(await origin.requests()).toEqual([]);
});

test('a sign-in redirect reaches the browser with its cookies, and the page keeps its hash', async ({
  context,
  page,
  origin,
}) => {
  const response = await page.goto('/sign-in#/chart/c1');

  const redirect = await response!.request().redirectedFrom()?.response();
  expect({
    status: redirect?.status(),
    location: redirect?.headers().location,
    cache: redirect?.headers()['cache-control'],
  }).toEqual({ status: 303, location: '/docs/', cache: 'no-store' });
  expect(page.url()).toBe(`${ORIGIN}/docs/#/chart/c1`);
  const cookies = await context.cookies(ORIGIN);
  expect(cookies.map(({ name, value }) => `${name}=${value}`).sort()).toEqual([
    'routes-hint=1',
    'routes-session=abc',
  ]);
  // The Worker returned the redirect rather than following it, so the origin saw one request.
  expect((await origin.requests()).map(({ path }) => path)).toEqual(['/sign-in']);
});

test('the events stream delivers its first event while the origin holds it open', async ({
  page,
}) => {
  await page.goto('/docs/');

  const first = await page.evaluate(async () => {
    const controller = new AbortController();
    const response = await fetch('/_studio/v1/events', { signal: controller.signal });
    const chunk = await response.body!.getReader().read();
    controller.abort();
    return {
      type: response.headers.get('content-type'),
      data: new TextDecoder().decode(chunk.value),
    };
  });

  expect(first).toEqual({ type: 'text/event-stream', data: 'data: hello\n\n' });
});

test('an origin 429 reaches the member as a 429 that is not cached', async ({ deploy }) => {
  const response = await deploy.get('/_studio/v1/limited');

  expect({
    status: response.status(),
    retry: response.headers()['retry-after'],
    cache: response.headers()['cache-control'],
  }).toEqual({ status: 429, retry: '60', cache: 'no-store' });
});

test('public server files keep the origin’s cache and security headers', async ({ deploy }) => {
  const response = await deploy.get('/_pages/fonts/body.woff2');

  expect({
    status: response.status(),
    cache: response.headers()['cache-control'],
    policy: response.headers()['content-security-policy'],
    body: await response.text(),
  }).toEqual({
    status: 200,
    cache: 'public, max-age=86400',
    policy: "default-src 'none'",
    body: 'font',
  });
});

test('a dropped origin connection is an uncached 503 that names nothing', async ({ deploy }) => {
  const response = await deploy.get('/_studio/v1/drop');

  expect({
    status: response.status(),
    cache: response.headers()['cache-control'],
    body: await response.text(),
  }).toEqual({ status: 503, cache: 'no-store', body: '' });
});

test('a deploy with no origin set refuses server paths and still serves the site', async ({
  unconfigured,
  origin,
}) => {
  const server = await unconfigured.get('/_studio/v1/me');
  const site = await unconfigured.get('/docs/');

  expect({
    server: [server.status(), server.headers()['cache-control'], await server.text()],
    site: site.status(),
  }).toEqual({ server: [503, 'no-store', ''], site: 200 });
  expect(await origin.requests()).toEqual([]);
});
