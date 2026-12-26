/**
 * Covers signed cookies, per-session CSRF, immediate access changes, the session cap and the end of
 * password sessions through real Better Auth.
 */

import { afterEach, expect, setSystemTime, spyOn, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { SESSION_CACHE_SECONDS, sessionCookieName } from '../../../src/accounts/auth';
import { createSessions, type SignInResult } from '../../../src/accounts/sessions';
import { changeRole, createMember, removeMember, setPassword } from '../../../src/accounts/users';
import { tempFolder } from '../../helpers/temp-folder';
import { identityFixture, password, secret } from './identity.test-support';
import {
  cookieHeaders,
  ORGANIZATION_ONLY,
  type StartSettings,
  startAccounts,
} from './start.test-support';

afterEach(() => setSystemTime());
const fixture = (secure = false) => identityFixture(secure, true);

/** Creates a member and signs in through the session service. */
async function signed(secure = false, elapsed = 0) {
  const deps = fixture(secure);
  if (elapsed) deps.advance(elapsed);
  const member = await createMember(deps.auth, {
    name: 'Dana',
    email: 'dana@example.org',
    password,
    role: 'member',
  });
  const result = await deps.sessions.signIn({ email: 'DANA@example.org', password });
  if (result.kind !== 'signed-in') throw new Error('sign-in failed');
  return { ...deps, member, headers: result.headers, request: cookieHeaders(result.headers) };
}
for (const secure of [true, false]) {
  test(`sign-in returns the complete ${secure ? 'secure' : 'loopback'} cookie attributes and resolves the member`, async () => {
    const deps = await signed(secure, SESSION_CACHE_SECONDS * 1000);
    const cookie = deps.headers
      .getSetCookie()
      .find((value) => value.startsWith(`${sessionCookieName(secure)}=`));
    if (!cookie) throw new Error('missing session cookie');
    expect(cookie.split('; ').slice(1).sort()).toEqual(
      (secure
        ? ['Max-Age=2592000', 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Strict']
        : ['Max-Age=2592000', 'Path=/', 'HttpOnly', 'SameSite=Strict']
      ).sort(),
    );
    const resolved = await deps.sessions.resolve(deps.request);
    if (!resolved) throw new Error('missing session');
    expect(resolved).toEqual({
      member: deps.member,
      sessionId: resolved.sessionId,
      expiresAt: expect.any(Number),
      csrf: createHmac('sha256', secret).update(`csrf:${resolved.sessionId}`).digest('base64url'),
      responseHeaders: expect.any(Headers),
    });
    expect(resolved.responseHeaders.getSetCookie()).toEqual([]);
  });
}
test('two sessions derive distinct CSRF values and reject each other, missing and truncated values', async () => {
  const deps = await signed();
  const another = await deps.sessions.signIn({ email: deps.member.email, password });
  if (another.kind !== 'signed-in') throw new Error('second sign-in failed');
  const first = await deps.sessions.resolve(deps.request);
  const second = await deps.sessions.resolve(cookieHeaders(another.headers));
  if (!first || !second) throw new Error('missing sessions');
  expect([first.csrf, second.csrf]).toEqual([
    createHmac('sha256', secret).update(`csrf:${first.sessionId}`).digest('base64url'),
    createHmac('sha256', secret).update(`csrf:${second.sessionId}`).digest('base64url'),
  ]);
  expect(first.csrf).not.toBe(second.csrf);
  expect([
    deps.sessions.csrfMatches(first, first.csrf),
    deps.sessions.csrfMatches(first, second.csrf),
    deps.sessions.csrfMatches(first, undefined),
    deps.sessions.csrfMatches(first, first.csrf.slice(1)),
  ]).toEqual([true, false, false, false]);
});
test('wrong and unknown credentials mismatch, pace per email, allow success after three and wait after four', async () => {
  const deps = await signed();
  const wrong = { email: deps.member.email.toUpperCase(), password: 'wrong password' };
  expect(await deps.sessions.signIn({ email: 'unknown@example.org', password })).toEqual({
    kind: 'mismatch',
  });
  expect(await deps.sessions.signIn({ email: 'malformed', password })).toEqual({
    kind: 'mismatch',
  });
  expect(await deps.sessions.signIn(wrong)).toEqual({ kind: 'mismatch' });
  expect(await deps.sessions.signIn(wrong)).toEqual({ kind: 'mismatch' });
  expect(await deps.sessions.signIn(wrong)).toEqual({ kind: 'mismatch' });
  expect(await deps.sessions.signIn({ email: deps.member.email, password })).toEqual({
    kind: 'signed-in',
    member: deps.member,
    headers: expect.any(Headers),
  });
  for (let n = 0; n < 4; n++)
    expect(await deps.sessions.signIn(wrong)).toEqual({ kind: 'mismatch' });
  expect(deps.backoff.check(deps.member.email)).toEqual({ kind: 'wait', retryAfterSeconds: 5 });
  const trace = spyOn(deps.db, 'prepare');
  try {
    expect(await deps.sessions.signIn({ email: deps.member.email, password })).toEqual({
      kind: 'wait',
      retryAfterSeconds: 5,
    });
    expect(trace.mock.calls).toEqual([]);
  } finally {
    trace.mockRestore();
  }
  deps.advance(5000);
  expect(await deps.sessions.signIn({ email: deps.member.email, password })).toEqual({
    kind: 'signed-in',
    member: deps.member,
    headers: expect.any(Headers),
  });
  expect(deps.backoff.check(deps.member.email)).toEqual({ kind: 'ok' });
});
test('sign-out clears cookies and a previously valid signed cookie no longer resolves', async () => {
  const deps = await signed();
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual(deps.member);
  const { headers } = await deps.sessions.signOut(deps.request);
  expect(headers.getSetCookie().map((value) => value.split('; ')[0])).toEqual([
    'openstudio_session=',
    'openstudio_session_data=',
    'openstudio_session_data=',
    'openstudio.dont_remember=',
  ]);
  for (const value of headers.getSetCookie())
    expect(value.split('; ').slice(1).sort()).toEqual(
      ['Max-Age=0', 'Path=/', 'HttpOnly', 'SameSite=Strict'].sort(),
    );
  expect(await deps.sessions.resolve(deps.request)).toBeNull();
});
test('removed member cannot use a still-signed cached session after accessChanged', async () => {
  const deps = await signed(false, SESSION_CACHE_SECONDS * 1000);
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual(deps.member);
  removeMember(deps.db, deps.member.id, deps.sessions.accessChanged);
  expect(await deps.sessions.resolve(deps.request)).toBeNull();
});
test('changed role is visible immediately within the cookie cache window', async () => {
  const deps = await signed(false, SESSION_CACHE_SECONDS * 1000);
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual(deps.member);
  changeRole({ ...deps, accessChanged: deps.sessions.accessChanged }, deps.member.id, 'admin');
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual({
    ...deps.member,
    role: 'admin',
  });
});
test('password reset invalidates a signed cached session immediately', async () => {
  const deps = await signed(false, SESSION_CACHE_SECONDS * 1000);
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual(deps.member);
  await setPassword(
    { ...deps, accessChanged: deps.sessions.accessChanged },
    deps.member.id,
    'the new password',
  );
  expect(await deps.sessions.resolve(deps.request)).toBeNull();
});
test('no cookie, garbage, expired and deleted sessions resolve to null', async () => {
  const deps = await signed();
  expect(await deps.sessions.resolve(new Headers())).toBeNull();
  expect(
    await deps.sessions.resolve(
      new Headers({ cookie: 'openstudio_session=garbage; openstudio_session_data=garbage' }),
    ),
  ).toBeNull();
  const tokenOnly = new Headers({ cookie: deps.request.get('cookie')?.split('; ')[0] ?? '' });
  deps.db.prepare('UPDATE "session" SET expiresAt = ?').run(new Date(0).toISOString());
  expect(await deps.sessions.resolve(tokenOnly)).toBeNull();
  const next = await deps.sessions.signIn({ email: deps.member.email, password });
  if (next.kind !== 'signed-in') throw new Error('sign-in failed');
  const nextToken = new Headers({
    cookie: cookieHeaders(next.headers).get('cookie')?.split('; ')[0] ?? '',
  });
  deps.db.run('DELETE FROM "session"');
  expect(await deps.sessions.resolve(nextToken)).toBeNull();
});
test('a cached check reads no SQL across twenty resolves and accessChanged expires after its margin', async () => {
  const deps = await signed(false, SESSION_CACHE_SECONDS * 1000);
  const resolved = await deps.sessions.resolve(deps.request);
  if (!resolved) throw new Error('missing session');
  const trace = spyOn(deps.db, 'prepare');
  try {
    for (let n = 0; n < 20; n++)
      expect(await deps.sessions.resolve(deps.request)).toEqual(resolved);
    expect(trace.mock.calls).toEqual([]);
    deps.sessions.accessChanged(deps.member.id);
    await deps.sessions.resolve(deps.request);
    expect(trace.mock.calls).not.toEqual([]);
    deps.advance((SESSION_CACHE_SECONDS + 30) * 1000);
    const fresh = await deps.sessions.signIn({ email: deps.member.email, password });
    if (fresh.kind !== 'signed-in') throw new Error('sign-in failed');
    trace.mockClear();
    const next = await deps.sessions.resolve(cookieHeaders(fresh.headers));
    if (!next) throw new Error('missing fresh session');
    expect(next).toEqual({
      member: deps.member,
      sessionId: next.sessionId,
      expiresAt: expect.any(Number),
      csrf: createHmac('sha256', secret).update(`csrf:${next.sessionId}`).digest('base64url'),
      responseHeaders: expect.any(Headers),
    });
    expect(next.responseHeaders.getSetCookie()).toEqual([]);
    expect(trace.mock.calls).toEqual([]);
  } finally {
    trace.mockRestore();
  }
});
test('resolve carries refreshed Set-Cookie headers from an authoritative sliding check', async () => {
  const deps = await signed();
  const tokenOnly = new Headers({ cookie: deps.request.get('cookie')?.split('; ')[0] ?? '' });
  deps.db
    .prepare('UPDATE "session" SET expiresAt = ?, updatedAt = ?')
    .run(
      new Date(Date.now() + 1000).toISOString(),
      new Date(Date.now() - 2 * 86400_000).toISOString(),
    );
  const resolved = await deps.sessions.resolve(tokenOnly);
  if (!resolved) throw new Error('missing slid session');
  expect(resolved.member).toEqual(deps.member);
  expect(resolved.responseHeaders.getSetCookie().map((value) => value.split('=')[0])).toEqual([
    'openstudio_session',
    'openstudio_session_data',
  ]);
});

test('parallel wrong-password sign-ins admit only three checks and recover after the wait', async () => {
  const deps = await signed();
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, index) =>
      deps.sessions.signIn({
        email: index % 2 ? deps.member.email : deps.member.email.toUpperCase(),
        password: 'wrong password',
      }),
    ),
  );
  expect(results).toEqual([
    ...Array.from({ length: 3 }, (): SignInResult => ({ kind: 'mismatch' })),
    ...Array.from({ length: 17 }, (): SignInResult => ({ kind: 'wait', retryAfterSeconds: 5 })),
  ]);
  expect(deps.backoff.check(deps.member.email)).toEqual({ kind: 'wait', retryAfterSeconds: 5 });
  expect(await deps.sessions.signIn({ email: deps.member.email, password })).toEqual({
    kind: 'wait',
    retryAfterSeconds: 5,
  });
  deps.advance(5000);
  expect(await deps.sessions.signIn({ email: deps.member.email, password })).toEqual({
    kind: 'signed-in',
    member: deps.member,
    headers: expect.any(Headers),
  });
  expect(deps.backoff.check(deps.member.email)).toEqual({ kind: 'ok' });
});

test('restart bypasses copied cookie caches until the startup window ends', async () => {
  const deps = await signed();
  const restart = createSessions({ ...deps, secret, now: () => Date.now() });
  deps.db.run('DELETE FROM "session"');
  expect(await restart.resolve(deps.request)).toBeNull();
  deps.advance(SESSION_CACHE_SECONDS * 1000);
  const result = await restart.signIn({ email: deps.member.email, password });
  if (result.kind !== 'signed-in') throw new Error('sign-in failed');
  const request = cookieHeaders(result.headers);
  const trace = spyOn(deps.db, 'prepare');
  try {
    for (let n = 0; n < 20; n++)
      expect((await restart.resolve(request))?.member).toEqual(deps.member);
    expect(trace.mock.calls).toEqual([]);
  } finally {
    trace.mockRestore();
  }
});

test('access changes bypass a cache for the extra thirty-second clock margin', async () => {
  const deps = await signed(false, SESSION_CACHE_SECONDS * 1000);
  deps.advance(30_000);
  const result = await deps.sessions.signIn({ email: deps.member.email, password });
  if (result.kind !== 'signed-in') throw new Error('sign-in failed');
  const request = cookieHeaders(result.headers);
  deps.advance(-30_000);
  removeMember(deps.db, deps.member.id, deps.sessions.accessChanged);
  deps.advance(SESSION_CACHE_SECONDS * 1000);
  expect(await deps.sessions.resolve(request)).toBeNull();
});

const HOUR = 3_600_000;
const SIGNED_IN_AT = Date.parse('2026-03-02T09:00:00Z');
const DANA = { email: 'dana@example.org', workspace: 'Metro Desk', password };
type Server = Awaited<ReturnType<typeof startAccounts>>;

/** Starts a folder whose admin is Dana, at a fixed time. */
async function dana(folder: string, settings: StartSettings = {}) {
  setSystemTime(SIGNED_IN_AT);
  return startAccounts(folder, { firstAdmin: DANA, ...settings });
}

/** Signs Dana in as another check already authenticated her, and returns the response headers. */
async function begin({ deps, db }: Server) {
  const row = db.prepare<{ id: string }, []>('SELECT id FROM "user"').get();
  const started = await deps.sessions.startSession(row?.id ?? '');
  if (!started) throw new Error('missing member');
  return started.headers;
}

/** When a request's session ends, or null when it has ended. */
const endOf = async ({ deps }: Server, request: Headers) =>
  (await deps.sessions.resolve(request))?.expiresAt ?? null;

// Better Auth slides a session once a day, so only a cap over 24 hours could slide. Checks four
// minutes apart are answered by the signed cookie cache in turn with the database.
for (const { way, hours, everyMinutes } of [
  { way: 'password', hours: 8, everyMinutes: 4 },
  { way: 'organization', hours: 72, everyMinutes: 60 },
] as const) {
  test(`with a ${hours} hour cap an active session begun by ${way} ends ${hours} hours after sign-in`, async () => {
    const server = await dana(tempFolder('openstudio-session-cap-'), { sessionHours: hours });
    const end = SIGNED_IN_AT + hours * HOUR;
    let headers: Headers;
    if (way === 'organization') headers = await begin(server);
    else {
      const result = await server.deps.sessions.signIn({ email: DANA.email, password });
      if (result.kind !== 'signed-in') throw new Error('sign-in failed');
      headers = result.headers;
    }
    expect(headers.getSetCookie()[0]).toContain(`; Max-Age=${hours * 3600};`);
    let request = cookieHeaders(headers);
    const token = request.get('cookie')?.split('; ')[0];
    for (let at = SIGNED_IN_AT; at < end; at += everyMinutes * 60_000) {
      setSystemTime(at);
      const resolved = await server.deps.sessions.resolve(request);
      expect(resolved?.expiresAt).toBe(end);
      const renewed = cookieHeaders(resolved?.responseHeaders ?? new Headers()).get('cookie');
      if (renewed) request = new Headers({ cookie: `${token}; ${renewed}` });
    }
    setSystemTime(end + 1);
    expect(await endOf(server, request)).toBeNull();
  });
}

test('turning the cap on counts sessions that already existed from their own sign-in', async () => {
  const folder = tempFolder('openstudio-session-cap-');
  const uncapped = await dana(folder);
  const old = cookieHeaders(await begin(uncapped));
  setSystemTime(SIGNED_IN_AT + 9 * HOUR);
  const recent = cookieHeaders(await begin(uncapped));
  // A check just before the restart leaves the old session a freshly signed cookie cache.
  const checked = await uncapped.deps.sessions.resolve(
    new Headers({ cookie: old.get('cookie')?.split('; ')[0] ?? '' }),
  );
  const cached = new Headers({
    cookie: `${old.get('cookie')?.split('; ')[0]}; ${cookieHeaders(checked?.responseHeaders ?? new Headers()).get('cookie')}`,
  });
  expect(await endOf(uncapped, cached)).toBe(SIGNED_IN_AT + 720 * HOUR);
  uncapped.stop();

  const capped = await startAccounts(folder, { sessionHours: 8 });
  expect(await endOf(capped, cached)).toBeNull();
  expect(await endOf(capped, recent)).toBe(SIGNED_IN_AT + 17 * HOUR);
  setSystemTime(SIGNED_IN_AT + 17 * HOUR + 1);
  expect(await endOf(capped, recent)).toBeNull();
});

test('without a cap an active session keeps sliding 30 days ahead', async () => {
  const server = await dana(tempFolder('openstudio-session-cap-'));
  const request = cookieHeaders(await begin(server));
  setSystemTime(SIGNED_IN_AT + 48 * HOUR);
  expect(await endOf(server, request)).toBe(SIGNED_IN_AT + (48 + 720) * HOUR);
});

test('each time passwords are turned off the next start ends earlier sessions once', async () => {
  const folder = tempFolder('openstudio-passwords-off-');
  const ended = async (server: Server, requests: Headers[]) => {
    const results = [];
    for (const request of requests) results.push((await endOf(server, request)) === null);
    return results;
  };
  const on = await dana(folder);
  const before = cookieHeaders(await begin(on));
  expect(await ended(on, [before])).toEqual([false]);
  on.stop();

  const off = await startAccounts(folder, { oidc: ORGANIZATION_ONLY });
  expect(await ended(off, [before])).toEqual([true]);
  const organization = cookieHeaders(await begin(off));
  off.stop();

  const restarted = await startAccounts(folder, { oidc: ORGANIZATION_ONLY });
  expect(await ended(restarted, [before, organization])).toEqual([true, false]);
  restarted.stop();

  const onAgain = await startAccounts(folder);
  expect(await ended(onAgain, [organization])).toEqual([false]);
  onAgain.stop();

  const offAgain = await startAccounts(folder, { oidc: ORGANIZATION_ONLY });
  expect(await ended(offAgain, [organization])).toEqual([true]);
});
