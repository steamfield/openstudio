/** Checks sign-out's session id and cookie clearing without an extra resolving check. */
import { afterEach, expect, spyOn, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { accountsDeps, setUp, signIn } from '../../helpers/accounts';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close();
});

/** Builds real accounts services with one signed-in member. */
async function fixture() {
  const deps = accountsDeps();
  cleanup.push(() => deps.db.close());
  const member = await setUp(deps);
  const browser = await signIn(deps, member.email);
  return { deps, browser };
}

test('sign-out returns the ended session id with clearing headers and no id for missing cookies', async () => {
  const { deps, browser } = await fixture();
  const headers = new Headers({ cookie: browser.cookie });
  const result = await deps.sessions.signOut(headers);
  expect(result).toEqual({ sessionId: browser.sessionId, headers: expect.any(Headers) });
  expect(result.headers.getSetCookie().map((value) => value.split(';')[0])).toEqual([
    '__Host-openstudio_session=',
    '__Host-openstudio_session_data=',
    '__Host-openstudio_session_data=',
    'openstudio.dont_remember=',
  ]);
  expect(await deps.sessions.resolve(headers)).toBeNull();
  for (const cookie of ['', 'garbage']) {
    const ended = await deps.sessions.signOut(new Headers({ cookie }));
    expect(ended).toEqual({ sessionId: null, headers: expect.any(Headers) });
    expect(ended.headers.getSetCookie()).toEqual([
      '__Host-openstudio_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
      '__Host-openstudio_session_data=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
      'openstudio.dont_remember=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
    ]);
  }
});

test('the sign-out page succeeds when an extra authoritative resolve would fail', async () => {
  const { deps, browser } = await fixture();
  const getSession = deps.auth.api.getSession;
  let checked = false;
  const sessionRead = spyOn(deps.auth.api, 'getSession').mockImplementation(
    new Proxy(getSession, {
      apply(target, receiver, args) {
        if (checked && args[0].query) throw new Error('An extra authoritative check failed.');
        checked = true;
        return Reflect.apply(target, receiver, args);
      },
    }),
  );
  cleanup.push(() => sessionRead.mockRestore());
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const response = await app.request(`${deps.site.origin}/sign-out`, {
    method: 'POST',
    headers: { host: deps.site.host, origin: deps.site.origin, cookie: browser.cookie },
  });
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
  expect(
    response.headers.getSetCookie().map((value) => ({
      name: value.split('=')[0],
      cleared: value.split(';')[0]?.endsWith('='),
    })),
  ).toEqual([
    { name: '__Host-openstudio_session_data', cleared: false },
    { name: '__Host-openstudio_session', cleared: true },
    { name: '__Host-openstudio_session_data', cleared: true },
    { name: '__Host-openstudio_session_data', cleared: true },
    { name: 'openstudio.dont_remember', cleared: true },
  ]);
  sessionRead.mockRestore();
  expect(await deps.sessions.resolve(new Headers({ cookie: browser.cookie }))).toBeNull();
});

test('a GET with the cookie of a signed-out session gets the complete signed_out envelope', async () => {
  const { deps, browser } = await fixture();
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const send = (path: string, init: RequestInit = {}) =>
    app.request(`${deps.site.origin}${path}`, {
      ...init,
      headers: {
        host: deps.site.host,
        origin: deps.site.origin,
        cookie: browser.cookie,
        'x-request-id': 'signed-out-library',
      },
    });
  const before = await send('/_studio/v1/charts');
  expect(before.status).toBe(200);
  const signedOut = await send('/sign-out', { method: 'POST' });
  expect([signedOut.status, signedOut.headers.get('location')]).toEqual([303, '/sign-in']);
  const refused = await send('/_studio/v1/charts');
  expect([refused.status, await refused.json()]).toEqual([
    401,
    {
      error: {
        code: 'signed_out',
        message: 'Signed out. Sign in again to save.',
        requestId: 'signed-out-library',
      },
    },
  ]);
});
