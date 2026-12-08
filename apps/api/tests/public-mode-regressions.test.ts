/** Public-mode input refusals and limiter boundaries through the fetch interface. */
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../src/app';
import { createLogger } from '../src/logging';
import type { Site } from '../src/public-url';
import { createTokenLimit } from '../src/token-limit';

const TOKEN = 'k'.repeat(40);
const SITE: Site = {
  origin: 'https://charts.localtest.me',
  host: 'charts.localtest.me',
  secure: true,
  trustProxy: true,
};
const page = (message = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to OpenStudio</title></head><body><main><h1>Sign in to OpenStudio</h1>${message}<form method="post" action="/sign-in"><label for="token">Token</label><input id="token" name="token" type="password" autocomplete="current-password" required autofocus><button type="submit">Sign in</button></form><p>Ask the person who runs this server for the token.</p></main></body></html>`;
const SIGN_IN = page();
const MISMATCH = page(`<p role="alert">That token doesn't match.</p>`);
const LIMITED = page('<p role="alert">Too many wrong tokens. Wait a minute and try again.</p>');
const CLEARED = '__Host-openstudio_token=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax';

function fixture(site: Site | null = SITE) {
  let clock = 0;
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: TOKEN,
    version: 'test',
    assets: { dir: resolve(import.meta.dirname, 'fixtures/assets') },
    store: createMemoryStore(),
    logger: createLogger('silent'),
    now: () => clock,
    ...(site ? { site } : {}),
    mcp: {
      origin: 'http://internal:6170',
      render: null,
      now: () => clock,
      newId: () => 'new-chart',
    },
  });
  return {
    send(
      path: string,
      headers: Record<string, string> = {},
      init: RequestInit = {},
      address = 'socket',
    ) {
      return app.fetch(
        new Request(`http://internal:6170${path}`, {
          ...init,
          headers: { host: SITE.host, ...headers },
        }),
        { remoteAddress: address },
      );
    },
    missingHost: () => app.fetch(new Request('http://internal/')),
    tick: (milliseconds: number) => {
      clock += milliseconds;
    },
  };
}

async function response(response: Response) {
  return [
    response.status,
    response.headers.get('set-cookie'),
    response.headers.get('referrer-policy'),
    response.headers.get('cache-control'),
    await response.text(),
  ];
}

const wrong = (attempt: number) => `/?token=wrong-${attempt}`;

test('public API roots and descendants keep API refusals while similar editor paths require sign-in', async () => {
  const { send } = fixture();
  const results = [];
  for (const path of ['/_studio', '/_studio/unknown', '/mcp', '/mcp/unknown']) {
    const result = await send(path);
    results.push([path, ...(await response(result))]);
  }
  for (const path of ['/_studioish', '/mcpish']) {
    const result = await send(path);
    results.push([path, ...(await response(result))]);
  }
  const health = await send('/_studio/v1/health');
  expect([results, [health.status, await health.json()]]).toEqual([
    [
      ['/_studio', 403, null, 'no-referrer', null, ''],
      ['/_studio/unknown', 403, null, 'no-referrer', null, ''],
      ['/mcp', 403, null, 'no-referrer', null, ''],
      ['/mcp/unknown', 403, null, 'no-referrer', null, ''],
      ['/_studioish', 401, null, 'same-origin', 'no-store', SIGN_IN],
      ['/mcpish', 401, null, 'same-origin', 'no-store', SIGN_IN],
    ],
    [200, { version: 'test' }],
  ]);
});

test('missing and invalid loopback Hosts receive the exact public 421 page', async () => {
  const { send, missingHost } = fixture();
  for (const host of ['', '127.0.0.1:65536', '[::1]:99999', 'localhost:abc']) {
    const result = await send('/', { host });
    expect([result.status, await result.text()]).toEqual([
      421,
      `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${SITE.origin}, and the request asked for ${host}.</p></html>`,
    ]);
  }
  const result = await missingHost();
  expect([result.status, await result.text()]).toEqual([
    421,
    `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${SITE.origin}, and the request asked for .</p></html>`,
  ]);
});

test('malformed query and cookie tokens are counted refusals with private sign-in pages', async () => {
  const { send } = fixture();
  for (let attempt = 0; attempt < 5; attempt++) {
    expect(await response(await send(`/?token=%E0%A4%A${attempt}`))).toEqual([
      401,
      null,
      'same-origin',
      'no-store',
      MISMATCH,
    ]);
    expect(
      await response(await send('/', { cookie: `__Host-openstudio_token=%E0%A4%A${attempt + 5}` })),
    ).toEqual([401, CLEARED, 'same-origin', 'no-store', SIGN_IN]);
  }
  expect(await response(await send('/'))).toEqual([429, null, 'same-origin', 'no-store', LIMITED]);
});

test('non-form and missing-field sign-ins share one empty-credential budget entry', async () => {
  const { send } = fixture();
  for (const [type, body] of [
    ['application/json', JSON.stringify({ token: TOKEN })],
    ['application/x-www-form-urlencoded', 'other=value'],
    ['multipart/form-data', 'missing boundary'],
    ['application/x-www-form-urlencoded', 'token=%E0%A4%A'],
    ['text/plain', `token=${TOKEN}`],
  ]) {
    for (let attempt = 0; attempt < 2; attempt++)
      expect(
        await response(
          await send(
            '/sign-in',
            { origin: SITE.origin, 'content-type': type },
            { method: 'POST', body },
          ),
        ),
      ).toEqual([401, null, 'same-origin', 'no-store', MISMATCH]);
  }
  for (let attempt = 0; attempt < 8; attempt++)
    expect(await response(await send(wrong(attempt)))).toEqual([
      401,
      null,
      'same-origin',
      'no-store',
      MISMATCH,
    ]);
  expect(await response(await send('/'))).toEqual([429, null, 'same-origin', 'no-store', LIMITED]);
});

test('trailing empty forwarded entries preserve the rightmost client budget', async () => {
  const { send } = fixture();
  for (let attempt = 0; attempt < 10; attempt++)
    await send(wrong(attempt), { 'x-forwarded-for': 'first, last, , ' });
  expect(await response(await send('/', { 'x-forwarded-for': 'last' }))).toEqual([
    429,
    null,
    'same-origin',
    'no-store',
    LIMITED,
  ]);
  expect(
    await response(await send('/', { 'x-forwarded-for': 'first, another-client, , ' })),
  ).toEqual([401, null, 'same-origin', 'no-store', SIGN_IN]);
});

test('a blocked bearer gets an empty 429 while health stays available', async () => {
  const { send } = fixture();
  for (let attempt = 0; attempt < 10; attempt++) await send(wrong(attempt));
  const blocked = await send('/mcp', { authorization: `Bearer ${TOKEN}` });
  expect([blocked.status, await blocked.text()]).toEqual([429, '']);
  const health = await send('/_studio/v1/health');
  expect([health.status, await health.json()]).toEqual([200, { version: 'test' }]);
});

test('the fixed minute starts at the first failure and resets at exactly one minute', async () => {
  const { send, tick } = fixture();
  await send(wrong(0));
  tick(59_999);
  for (let attempt = 1; attempt < 10; attempt++) await send(wrong(attempt));
  expect(await response(await send('/'))).toEqual([429, null, 'same-origin', 'no-store', LIMITED]);
  tick(1);
  expect(await response(await send('/'))).toEqual([401, null, 'same-origin', 'no-store', SIGN_IN]);
});

test('the bounded address map clears old budgets when adding beyond 4096 addresses', async () => {
  const { send } = fixture();
  for (let attempt = 0; attempt < 10; attempt++) await send(wrong(attempt));
  for (let address = 1; address < 4096; address++)
    await send(wrong(0), {}, {}, `client-${address}`);
  expect(await response(await send('/'))).toEqual([429, null, 'same-origin', 'no-store', LIMITED]);
  await send(wrong(0), {}, {}, 'next-client');
  expect(await response(await send('/'))).toEqual([401, null, 'same-origin', 'no-store', SIGN_IN]);
});

test('loopback public requests stay on the public origin and require the editor token', async () => {
  const { send } = fixture();
  for (const host of ['localhost:6170', '[::1]:6170']) {
    const result = await send('/', { host });
    expect([result.headers.get('location'), ...(await response(result))]).toEqual([
      null,
      401,
      null,
      'same-origin',
      'no-store',
      SIGN_IN,
    ]);
  }
});

test('empty forwarding preserves separate socket budgets', async () => {
  const { send } = fixture();
  for (let attempt = 0; attempt < 10; attempt++)
    await send(wrong(attempt), { 'x-forwarded-for': ', , ' });
  expect(await response(await send('/', { 'x-forwarded-for': '' }))).toEqual([
    429,
    null,
    'same-origin',
    'no-store',
    LIMITED,
  ]);
  expect(
    await response(await send('/', { 'x-forwarded-for': ', , ' }, {}, 'another-socket')),
  ).toEqual([401, null, 'same-origin', 'no-store', SIGN_IN]);
});

test('an app without a site keeps the local empty 421 for a domain Host', async () => {
  const { send } = fixture(null);
  const result = await send('/');
  expect([result.status, await result.text()]).toEqual([421, '']);
});

test('public preflights stay 405 while blocked APIs precede origin checks', async () => {
  const { send } = fixture();
  const results = [];
  for (const path of ['/mcp', '/nested/editor']) {
    const result = await send(path, {}, { method: 'OPTIONS' });
    results.push([result.status, await result.text()]);
  }
  for (let attempt = 0; attempt < 10; attempt++) await send(wrong(attempt));
  for (const path of ['/mcp', '/_studio/v1/presence']) {
    const result = await send(
      path,
      { origin: 'https://evil.test', 'content-type': 'text/plain' },
      {
        method: 'POST',
        body: 'wrong',
      },
    );
    results.push([result.status, await result.text()]);
  }
  expect(results).toEqual([
    [405, ''],
    [405, ''],
    [429, ''],
    [429, ''],
  ]);
});

test.each([
  '/a%0d%0aX:%20y',
  '/caf%C3%A9',
])('public token and proxy redirects preserve the encoded path %s', async (path) => {
  const { send } = fixture();
  const exchanged = await send(`${path}?token=${TOKEN}&extra=removed`);
  const forwarded = await send(`${path}?x=1`, { 'x-forwarded-proto': 'http' });
  expect([
    [exchanged.status, exchanged.headers.get('location'), ...(await response(exchanged)).slice(1)],
    [
      forwarded.status,
      forwarded.headers.get('location'),
      forwarded.headers.get('set-cookie'),
      await forwarded.text(),
    ],
  ]).toEqual([
    [
      303,
      `${SITE.origin}${path}`,
      `__Host-openstudio_token=${TOKEN}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`,
      'no-referrer',
      'no-store',
      '',
    ],
    [308, `${SITE.origin}${path}?x=1`, null, ''],
  ]);
});

test('an eleventh distinct failure leaves the limit and its fixed window unchanged', () => {
  let clock = 0;
  const reports: { kind: 'wrong-token' | 'limited'; address: string }[] = [];
  const limit = createTokenLimit(
    () => clock,
    (event) => reports.push(event),
  );
  for (let attempt = 0; attempt < 10; attempt++) limit.failed('client', `wrong-${attempt}`);
  clock = 59_999;
  limit.failed('client', 'eleventh');
  expect([limit.blocked('client'), reports]).toEqual([
    true,
    [
      { kind: 'wrong-token', address: 'client' },
      { kind: 'limited', address: 'client' },
    ],
  ]);
  clock = 60_000;
  expect(limit.blocked('client')).toBe(false);
  limit.failed('client', 'eleventh');
  expect([limit.blocked('client'), reports]).toEqual([
    false,
    [
      { kind: 'wrong-token', address: 'client' },
      { kind: 'limited', address: 'client' },
      { kind: 'wrong-token', address: 'client' },
    ],
  ]);
});
