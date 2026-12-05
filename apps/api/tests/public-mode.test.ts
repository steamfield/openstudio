/** Public URL mode's Host check, sign-in, cookie, origins, forwarded headers and token limit. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { parseProject } from '@openstudio/core/project';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../src/app';
import { serverTagHtml } from '../src/assets';
import { createLogger } from '../src/logging';
import type { Site } from '../src/public-url';
import type { LogRecord } from './helpers/app';

const TOKEN = 'k'.repeat(40);
const HOST = 'charts.localtest.me';
const ORIGIN = `https://${HOST}`;
const PROXY = '172.18.0.2';
const CLIENT = '203.0.113.5';
const SECURE: Site = { origin: ORIGIN, host: HOST, secure: true, trustProxy: false };
const COOKIE = `__Host-openstudio_token=${TOKEN}`;
const SET_COOKIE = `${COOKIE}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`;
const INDEX = readFileSync(resolve(import.meta.dirname, 'fixtures/assets/index.html'), 'utf8');
const EDITOR = INDEX.replace(
  '</head>',
  `${serverTagHtml({ token: TOKEN, folder: '/tmp/example', version: 'test' })}</head>`,
);
const MINUTE = 60_000;

const page = (message = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to OpenStudio</title></head><body><main><h1>Sign in to OpenStudio</h1>${message}<form method="post" action="/sign-in"><label for="token">Token</label><input id="token" name="token" type="password" autocomplete="current-password" required autofocus><button type="submit">Sign in</button></form><p>Ask the person who runs this server for the token.</p></main></body></html>`;
const SIGN_IN = page();
const MISMATCH = page(`<p role="alert">That token doesn't match.</p>`);
const LIMITED = page('<p role="alert">Too many wrong tokens. Wait a minute and try again.</p>');
const wrongHost = (host: string) =>
  `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${ORIGIN}, and the request asked for ${host}.</p></html>`;

const chart = chartFixture('public-chart');

async function publicApp(site: Site | null = SECURE) {
  let clock = 1_000;
  const records: LogRecord[] = [];
  const logger = createLogger('debug', {
    write: (line: string) => {
      records.push(JSON.parse(line) as LogRecord);
    },
  });
  const store = createMemoryStore();
  await store.put(chart);
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: TOKEN,
    requireEditorToken: true,
    version: 'test',
    assets: { dir: resolve(import.meta.dirname, 'fixtures/assets') },
    store,
    logger,
    now: () => clock,
    // A loopback origin on purpose: in public mode the site's origin wins.
    mcp: {
      origin: 'http://127.0.0.1:6170',
      now: () => clock,
      newId: () => 'new-chart',
      render: null,
    },
    ...(site ? { site } : {}),
  });
  const send = (
    path: string,
    init: RequestInit & { headers?: Record<string, string> } = {},
    address = CLIENT,
  ) =>
    app.fetch(
      new Request(`http://internal:6170${path}`, {
        ...init,
        headers: { host: site?.host ?? HOST, ...init.headers },
      }),
      { remoteAddress: address },
    );
  return {
    send,
    records,
    store,
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

const signIn = (token: string, headers: Record<string, string> = { origin: ORIGIN }) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams({ token }).toString(),
});

const mcpCall = (headers: Record<string, string>, name = 'list_charts', args = {}) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    ...headers,
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  }),
});

const presence = (headers: Record<string, string>) => ({
  method: 'PUT',
  headers: { 'content-type': 'application/json', 'x-openstudio-token': TOKEN, ...headers },
  body: JSON.stringify({ tab: 'tab-1', chart: null, visible: true }),
});

async function summary(response: Response) {
  return [
    response.status,
    response.headers.get('location'),
    response.headers.get('set-cookie'),
    await response.text(),
  ];
}

test('the configured host and loopback are answered, and every other host gets the 421 page', async () => {
  const { send } = await publicApp();
  for (const host of [HOST, 'Charts.LocalTest.ME', '127.0.0.1:6170', 'localhost:6170']) {
    const response = await send('/_studio/v1/health', { headers: { host } });
    expect([host, response.status]).toEqual([host, 200]);
  }
  for (const host of [
    'evil.test',
    `${HOST}.evil.test`,
    `evil.${HOST}`,
    `${HOST}:8443`,
    'xcharts.localtest.me',
  ]) {
    const response = await send('/', { headers: { host } });
    expect([response.status, response.headers.get('content-type'), await response.text()]).toEqual([
      421,
      'text/html; charset=UTF-8',
      wrongHost(host),
    ]);
  }
});

test('the 421 page escapes the requested host', async () => {
  const { send } = await publicApp();
  const response = await send('/', { headers: { host: 'a<b"c' } });
  expect([response.status, await response.text()]).toEqual([421, wrongHost('a&lt;b&quot;c')]);
});

test('local mode still answers a domain host with an empty 421', async () => {
  const { send } = await publicApp(null);
  const response = await send('/', { headers: { host: HOST } });
  expect([response.status, await response.text()]).toEqual([421, '']);
});

test('an unsigned visit gets the sign-in page with a same-origin referrer policy', async () => {
  const { send } = await publicApp();
  for (const path of ['/', '/assets/editor.js', '/nested/editor']) {
    const response = await send(path);
    expect([
      response.status,
      response.headers.get('content-type'),
      response.headers.get('referrer-policy'),
      response.headers.get('cache-control'),
      response.headers.get('set-cookie'),
      await response.text(),
    ]).toEqual([401, 'text/html; charset=UTF-8', 'same-origin', 'no-store', null, SIGN_IN]);
  }
});

test('signing in with the right token sets a secure cookie that opens the editor', async () => {
  const { send } = await publicApp();
  const wrong = await send('/sign-in', signIn('wrong'));
  expect(await summary(wrong)).toEqual([401, null, null, MISMATCH]);
  const right = await send('/sign-in', signIn(TOKEN));
  expect(await summary(right)).toEqual([303, `${ORIGIN}/`, SET_COOKIE, '']);
  const opened = await send('/', { headers: { cookie: COOKIE } });
  expect([opened.status, await opened.text()]).toEqual([200, EDITOR]);
});

test('a wrong cookie is cleared, shows the sign-in page and counts toward the limit', async () => {
  const { send } = await publicApp();
  const cleared = `__Host-openstudio_token=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = await send('/', {
      headers: { cookie: `__Host-openstudio_token=stale-${attempt}` },
    });
    expect(await summary(response)).toEqual([401, null, cleared, SIGN_IN]);
  }
  expect(await summary(await send('/sign-in', signIn(TOKEN)))).toEqual([429, null, null, LIMITED]);
});

test('an http public URL sets a plain cookie and redirects to its own origin', async () => {
  const site: Site = {
    origin: 'http://lan.test:8080',
    host: 'lan.test:8080',
    secure: false,
    trustProxy: false,
  };
  const { send } = await publicApp(site);
  const response = await send('/sign-in', signIn(TOKEN, { origin: site.origin }));
  expect(await summary(response)).toEqual([
    303,
    'http://lan.test:8080/',
    `openstudio_token=${TOKEN}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax`,
    '',
  ]);
  const opened = await send('/', { headers: { cookie: `openstudio_token=${TOKEN}` } });
  expect([opened.status, await opened.text()]).toEqual([200, EDITOR]);
});

test.each([
  ['a foreign origin', { origin: 'https://evil.test' }],
  ['the http scheme of the site', { origin: `http://${HOST}` }],
  ['a null origin', { origin: 'null' }],
  ['a null origin from another site', { origin: 'null', 'sec-fetch-site': 'cross-site' }],
  ['no origin from another site', { 'sec-fetch-site': 'cross-site' }],
  ['no origin and no fetch metadata', {}],
])('a sign-in post with %s is refused', async (_label, headers) => {
  const { send } = await publicApp();
  const response = await send('/sign-in', signIn(TOKEN, headers));
  expect(await summary(response)).toEqual([403, null, null, '']);
});

test.each([
  ['the site origin', { origin: ORIGIN }],
  ['no origin from the same origin', { 'sec-fetch-site': 'same-origin' }],
  ['a null origin from the same origin', { origin: 'null', 'sec-fetch-site': 'same-origin' }],
])('a sign-in post with %s is accepted', async (_label, headers) => {
  const { send } = await publicApp();
  const response = await send('/sign-in', signIn(TOKEN, headers));
  expect(await summary(response)).toEqual([303, `${ORIGIN}/`, SET_COOKIE, '']);
});

test('the token link signs in and redirects to the public origin without its query', async () => {
  const { send } = await publicApp();
  for (const path of ['/', '/nested/editor']) {
    const response = await send(`${path}?token=${TOKEN}&extra=removed`);
    expect(await summary(response)).toEqual([303, `${ORIGIN}${path}`, SET_COOKIE, '']);
  }
});

test('studio writes need the site origin', async () => {
  const { send } = await publicApp();
  const accepted = await send('/_studio/v1/presence', presence({ origin: ORIGIN }));
  expect([accepted.status, await accepted.text()]).toEqual([204, '']);
  for (const origin of [`http://${HOST}`, 'http://127.0.0.1:6170', 'https://evil.test']) {
    const refused = await send('/_studio/v1/presence', presence({ origin }));
    expect([origin, refused.status, await refused.text()]).toEqual([origin, 403, '']);
  }
});

test('MCP takes the bearer from the site origin and links charts at the public origin', async () => {
  const { send } = await publicApp();
  const refused = await send('/mcp', mcpCall({ origin: ORIGIN }));
  expect([refused.status, await refused.text()]).toEqual([403, '']);
  const foreign = await send(
    '/mcp',
    mcpCall({ origin: 'http://127.0.0.1:6170', authorization: `Bearer ${TOKEN}` }),
  );
  expect([foreign.status, await foreign.text()]).toEqual([403, '']);
  const read = await send(
    '/mcp',
    mcpCall({ origin: ORIGIN, authorization: `Bearer ${TOKEN}` }, 'read_chart', {
      id: 'public-chart',
    }),
  );
  expect(read.status).toBe(200);
  expect(await read.json()).toEqual({
    jsonrpc: '2.0',
    id: 1,
    result: {
      content: [
        {
          type: 'text',
          text: [
            renderContext(buildAssistantContext(parseProject(chart.body), { sendRows: true })),
            'Revision: 1',
            `Editor: ${ORIGIN}/#/chart/public-chart`,
          ].join('\n\n'),
        },
      ],
    },
  });
});

test('with trust proxy a forwarded plain-http request is sent to the https origin', async () => {
  const { send } = await publicApp({ ...SECURE, trustProxy: true });
  const forwarded = await send('/nested/editor?x=1', { headers: { 'x-forwarded-proto': 'http' } });
  expect(await summary(forwarded)).toEqual([308, `${ORIGIN}/nested/editor?x=1`, null, '']);
  const secure = await send('/', { headers: { 'x-forwarded-proto': 'https' } });
  expect(await summary(secure)).toEqual([401, null, null, SIGN_IN]);
});

test('without trust proxy the forwarded protocol is ignored', async () => {
  const { send } = await publicApp();
  const response = await send('/', { headers: { 'x-forwarded-proto': 'http' } });
  expect(await summary(response)).toEqual([401, null, null, SIGN_IN]);
});

test('repeating one wrong token across form, header and bearer checks still allows sign-in', async () => {
  const { send } = await publicApp();
  for (let attempt = 0; attempt < 20; attempt++) {
    expect(await summary(await send('/sign-in', signIn('stale')))).toEqual([
      401,
      null,
      null,
      MISMATCH,
    ]);
    expect(
      await summary(
        await send('/_studio/v1/charts', {
          headers: { 'x-openstudio-token': 'stale' },
        }),
      ),
    ).toEqual([403, null, null, '']);
    expect(await summary(await send('/mcp', mcpCall({ authorization: 'Bearer stale' })))).toEqual([
      403,
      null,
      null,
      '',
    ]);
  }
  expect(await summary(await send('/sign-in', signIn(TOKEN)))).toEqual([
    303,
    `${ORIGIN}/`,
    SET_COOKIE,
    '',
  ]);
});

test('ten wrong tokens from any check block that address for a minute, even with the right token', async () => {
  const { send, tick } = await publicApp();
  const failures = [
    ...Array.from({ length: 4 }, (_, attempt) => send('/sign-in', signIn(`wrong-${attempt}`))),
    send('/?token=wrong-4'),
    send('/nested?token=wrong-5'),
    send('/_studio/v1/charts', { headers: { 'x-openstudio-token': 'wrong-6' } }),
    send('/_studio/v1/charts', { headers: { 'x-openstudio-token': 'wrong-7' } }),
    send('/mcp', mcpCall({ authorization: 'Bearer wrong-8' })),
    send('/mcp', mcpCall({ authorization: 'Bearer wrong-9' })),
  ];
  expect((await Promise.all(failures)).map((response) => response.status)).toEqual([
    401, 401, 401, 401, 401, 401, 403, 403, 403, 403,
  ]);
  expect(await summary(await send('/sign-in', signIn(TOKEN)))).toEqual([429, null, null, LIMITED]);
  const api = await send('/_studio/v1/charts', { headers: { 'x-openstudio-token': TOKEN } });
  expect([api.status, await api.text()]).toEqual([429, '']);
  const mcp = await send('/mcp', mcpCall({ authorization: `Bearer ${TOKEN}` }));
  expect([mcp.status, await mcp.text()]).toEqual([429, '']);
  const other = await send('/sign-in', signIn('wrong'), '203.0.113.6');
  expect(await summary(other)).toEqual([401, null, null, MISMATCH]);
  tick(MINUTE + 1);
  expect(await summary(await send('/sign-in', signIn(TOKEN)))).toEqual([
    303,
    `${ORIGIN}/`,
    SET_COOKIE,
    '',
  ]);
});

test('with trust proxy the limit keys on the rightmost forwarded address', async () => {
  const { send } = await publicApp({ ...SECURE, trustProxy: true });
  const from = (client: string, token: string) =>
    send(
      '/sign-in',
      signIn(token, { origin: ORIGIN, 'x-forwarded-for': `198.51.100.250, ${client}` }),
      PROXY,
    );
  for (let attempt = 0; attempt < 10; attempt++) await from('198.51.100.1', `wrong-${attempt}`);
  expect((await from('198.51.100.1', TOKEN)).status).toBe(429);
  expect((await from('198.51.100.2', TOKEN)).status).toBe(303);
});

test('without trust proxy forwarded addresses are ignored and the socket address is limited', async () => {
  const { send } = await publicApp();
  const from = (client: string, token: string) =>
    send('/sign-in', signIn(token, { origin: ORIGIN, 'x-forwarded-for': client }), PROXY);
  for (let attempt = 0; attempt < 10; attempt++) await from('198.51.100.1', `wrong-${attempt}`);
  expect((await from('198.51.100.2', TOKEN)).status).toBe(429);
});

test('refusal warnings behind a trusted proxy are kept per forwarded client', async () => {
  const { send, records } = await publicApp({ ...SECURE, trustProxy: true });
  for (const client of ['198.51.100.1', '198.51.100.2', '198.51.100.1'])
    await send('/', { headers: { host: 'evil.test', 'x-forwarded-for': client } }, PROXY);
  expect(
    records
      .filter((record) => record.msg === 'request refused')
      .map((record) => [record.remoteAddress, record.status]),
  ).toEqual([
    ['198.51.100.1', 421],
    ['198.51.100.2', 421],
  ]);
});

test('public warnings distinguish unsigned visits, wrong tokens and lockouts per window', async () => {
  const { send, records, tick } = await publicApp();
  expect(await summary(await send('/'))).toEqual([401, null, null, SIGN_IN]);
  for (let attempt = 0; attempt < 2; attempt++) {
    const host = await send('/', { headers: { host: 'evil.test' } });
    expect([host.status, await host.text()]).toEqual([421, wrongHost('evil.test')]);
    const api = await send('/_studio/v1/charts');
    expect([api.status, await api.text()]).toEqual([403, '']);
  }
  for (let attempt = 0; attempt < 10; attempt++)
    expect(await summary(await send('/sign-in', signIn(`wrong-${attempt}`)))).toEqual([
      401,
      null,
      null,
      MISMATCH,
    ]);
  for (let attempt = 0; attempt < 2; attempt++)
    expect(await summary(await send('/sign-in', signIn(TOKEN)))).toEqual([
      429,
      null,
      null,
      LIMITED,
    ]);
  expect(
    records.filter((record) => record.level === 'warn').map(({ time: _time, ...record }) => record),
  ).toEqual([
    { level: 'warn', msg: 'request refused', remoteAddress: CLIENT, status: 421 },
    { level: 'warn', msg: 'wrong token', remoteAddress: CLIENT },
    { level: 'warn', msg: 'wrong-token limit reached', remoteAddress: CLIENT },
  ]);
  tick(MINUTE);
  expect(await summary(await send('/sign-in', signIn('wrong-0')))).toEqual([
    401,
    null,
    null,
    MISMATCH,
  ]);
  expect(
    records.filter((record) => record.level === 'warn').map(({ time: _time, ...record }) => record),
  ).toEqual([
    { level: 'warn', msg: 'request refused', remoteAddress: CLIENT, status: 421 },
    { level: 'warn', msg: 'wrong token', remoteAddress: CLIENT },
    { level: 'warn', msg: 'wrong-token limit reached', remoteAddress: CLIENT },
    { level: 'warn', msg: 'wrong token', remoteAddress: CLIENT },
  ]);
});

test('local refusal warnings keep one shared host and API budget and omit sign-in refusals', async () => {
  const { send, records } = await publicApp(null);
  const host = '127.0.0.1:6170';
  for (let attempt = 0; attempt < 2; attempt++) {
    const editor = await send('/', { headers: { host } });
    expect([editor.status, await editor.text()]).toEqual([
      401,
      '<!doctype html><html lang="en"><title>OpenStudio</title><p>Open the link the terminal printed to use OpenStudio.</p></html>',
    ]);
    const api = await send('/_studio/v1/charts', { headers: { host } });
    expect([api.status, await api.text()]).toEqual([403, '']);
    const refusedHost = await send('/');
    expect([refusedHost.status, await refusedHost.text()]).toEqual([421, '']);
  }
  expect(
    records
      .filter((record) => record.level === 'warn')
      .map(({ msg, remoteAddress, status }) => ({ msg, remoteAddress, status })),
  ).toEqual([{ msg: 'local request refused', remoteAddress: CLIENT, status: 403 }]);
});
