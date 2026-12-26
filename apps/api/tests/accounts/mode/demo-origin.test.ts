/** A trusted router preserves the real visitor's budget and lets a static app use this session. */
import { afterEach, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { accountsDeps, PASSWORD, setUp, signIn } from '../../helpers/accounts';

const secret = 'demo-secret-1234567890123456789012345';
const opened: ReturnType<typeof accountsDeps>[] = [];
afterEach(() => {
  for (const deps of opened.splice(0)) deps.db.close();
});

async function demo() {
  const deps = accountsDeps();
  opened.push(deps);
  await setUp(deps);
  const site = deps.site;
  site.editorPath = '/app/';
  site.originSecret = secret;
  site.trustProxy = true;
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site,
    token: '',
    folder: '/desk',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  function send(
    path: string,
    headers: Record<string, string> = {},
    form?: Record<string, string>,
    remoteAddress = '192.0.2.30',
  ) {
    return app.request(
      site.origin + path,
      {
        headers: { host: site.host, origin: site.origin, ...headers },
        ...(form ? { method: 'POST', body: new URLSearchParams(form) } : {}),
      },
      { remoteAddress },
    );
  }
  return { deps, send };
}
const routed = { 'x-openstudio-origin': secret, 'x-openstudio-client-ip': '192.0.2.21' };

test('requires the router secret even with a loopback Host, except for health', async () => {
  const { send } = await demo();
  const replies = await Promise.all([
    send('/sign-in'),
    send('/sign-in', { host: 'localhost', 'x-openstudio-origin': 'wrong' }),
    send('/sign-in', routed),
    send('/sign-in', {}, undefined, '127.0.0.1'),
    send('/sign-in', {}, undefined, '::1'),
    send('/sign-in', routed, undefined, '127.0.0.1'),
    send('/_studio/v1/health'),
  ]);
  expect(replies.map((r) => r.status)).toEqual([403, 403, 200, 403, 403, 200, 200]);
});
test('separates visitor budgets and ignores spoofed forwarding chains', async () => {
  const { send } = await demo();
  for (let i = 0; i < 30; i++) await send('/sign-in/oidc', routed, {});
  expect(
    (await send('/sign-in/oidc', { ...routed, 'x-forwarded-for': '192.0.2.32' }, {})).status,
  ).toBe(429);
  expect(
    (await send('/sign-in/oidc', { ...routed, 'x-openstudio-client-ip': '192.0.2.22' }, {})).status,
  ).toBe(403);
});
test('me hands a signed-in demo tab the private credential and version, with no caching', async () => {
  const { deps, send } = await demo();
  const user = await signIn(deps, 'ada@example.org');
  const response = await send('/_studio/v1/me', { ...routed, cookie: user.cookie });
  expect(await response.json()).toEqual({
    ...user.member,
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: true,
    version: 'test',
    csrf: user.csrf,
  });
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect((await send('/_studio/v1/me', routed)).status).toBe(401);
});
test('password sign-in remembers only a non-secret hint and returns to the chart under /app/', async () => {
  const { send } = await demo();
  const response = await send('/sign-in', routed, {
    email: 'ada@example.org',
    password: PASSWORD,
    next: '#/chart/abc',
  });
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain('href="/app/#/chart/abc"');
  expect(html).toContain("localStorage.setItem('openstudio:member','1')");
  expect(html).not.toContain(secret);
  expect(html).not.toContain(PASSWORD);
});
