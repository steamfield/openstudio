/** Covers public mode's wrong-token limit, forwarded addresses and refusal warnings. */
import { expect, test } from 'bun:test';
import { createTokenLimit } from '../../src/token-limit';
import {
  CLIENT,
  fixture,
  LIMITED,
  MINUTE,
  MISMATCH,
  mcpCall,
  ORIGIN,
  PROXY,
  publicApp,
  response,
  SECURE,
  SET_COOKIE,
  SIGN_IN,
  SITE,
  signIn,
  summary,
  TOKEN,
  wrong,
  wrongHost,
} from './public-mode.test-support';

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
