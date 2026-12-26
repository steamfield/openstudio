/** Covers which requests a public site answers by Host, transport and origin secret. */
import { expect, test } from 'bun:test';
import { ORIGIN, publicApp, SECURE, TOKEN, wrongHost } from './public-mode.test-support';

const ORIGIN_SECRET = 'router-secret-with-at-least-32-characters';
const PROXIED = { ...SECURE, trustProxy: true, originSecret: ORIGIN_SECRET };
const ROUTED = { 'x-openstudio-origin': ORIGIN_SECRET };

test.each([
  ['a foreign Host', { ...ROUTED, host: '10.0.0.1' }],
  ['plain http forwarded to an https site', { ...ROUTED, 'x-forwarded-proto': 'http' }],
  ['no origin secret', {}],
  ['all three, as a load balancer probes', { host: '10.0.0.1:6170', 'x-forwarded-proto': 'http' }],
])('a public site answers its health probe with %s', async (_label, headers) => {
  const { send } = await publicApp(PROXIED);
  const response = await send('/_studio/v1/health', { headers });
  expect([response.status, await response.json()]).toEqual([200, { version: 'test' }]);
});

test.each(['/', '/mcp', '/_studio/v1/charts', '/_studio/v1/health/', '/_studio/v1/healthz'])(
  'a public site refuses a foreign Host on %s',
  async (path) => {
    const { send } = await publicApp(PROXIED);
    const response = await send(path, {
      headers: { ...ROUTED, host: '10.0.0.1', 'x-openstudio-token': TOKEN },
    });
    expect([response.status, await response.text()]).toEqual([421, wrongHost('10.0.0.1')]);
  },
);

test('a public API path beside health still needs the origin secret and https', async () => {
  const { send } = await publicApp(PROXIED);
  const unrouted = await send('/_studio/v1/charts', { headers: { 'x-openstudio-token': TOKEN } });
  expect([unrouted.status, await unrouted.text()]).toEqual([403, '']);
  const plain = await send('/_studio/v1/charts', {
    headers: { ...ROUTED, 'x-openstudio-token': TOKEN, 'x-forwarded-proto': 'http' },
  });
  expect([plain.status, plain.headers.get('location')]).toEqual([
    308,
    `${ORIGIN}/_studio/v1/charts`,
  ]);
});
