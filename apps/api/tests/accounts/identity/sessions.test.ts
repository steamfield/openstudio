/** Covers signed cookies, per-session CSRF and immediate access changes through real Better Auth. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { createAuth, SESSION_CACHE_SECONDS, sessionCookieName } from '../../../src/accounts/auth';
import { createBackoff } from '../../../src/accounts/backoff';
import { createSessions } from '../../../src/accounts/sessions';
import { changeRole, createMember, removeMember, setPassword } from '../../../src/accounts/users';
import { migrate } from '../../../src/db/migrate';
import { MIGRATIONS } from '../../../src/db/migrations';

const handles: Database[] = [];
afterEach(() => {
  for (const db of handles.splice(0)) db.close();
});

/** A valid password used by the real Argon2id hasher. */
const password = 'twelve words are enough';
/** The server secret used to check the complete CSRF derivation. */
const secret = 'identity-tests-secret-at-least-32-characters';

/** Opens an isolated migrated database and the services a server shares.
 * @throws Database errors when the fixture cannot be initialized.
 */
function fixture(secure = false) {
  const db = new Database(':memory:', { strict: true });
  handles.push(db);
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  const auth = createAuth({
    database: db,
    secret,
    secure,
    origin: secure ? 'https://studio.example.org' : 'http://localhost:6170',
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  let now = Date.now();
  const backoff = createBackoff(() => now);
  const sessions = createSessions({ auth, db, backoff, secret, now: () => now });
  return {
    db,
    auth,
    backoff,
    sessions,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

/** Builds request cookies from every Set-Cookie header returned by Better Auth. */
function cookieHeaders(headers: Headers): Headers {
  return new Headers({
    cookie: headers
      .getSetCookie()
      .map((cookie) => cookie.split(';')[0])
      .join('; '),
  });
}

/** Creates a member and signs in through the session service. */
async function signed(secure = false) {
  const deps = fixture(secure);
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
    const deps = await signed(secure);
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
  const headers = await deps.sessions.signOut(deps.request);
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
  const deps = await signed();
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual(deps.member);
  removeMember(deps.db, deps.member.id, deps.sessions.accessChanged);
  expect(await deps.sessions.resolve(deps.request)).toBeNull();
});
test('changed role is visible immediately within the cookie cache window', async () => {
  const deps = await signed();
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual(deps.member);
  changeRole(deps.db, deps.member.id, 'admin', deps.sessions.accessChanged);
  expect((await deps.sessions.resolve(deps.request))?.member).toEqual({
    ...deps.member,
    role: 'admin',
  });
});
test('password reset invalidates a signed cached session immediately', async () => {
  const deps = await signed();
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
test('a cached check reads no SQL across twenty resolves and accessChanged expires after the cache window', async () => {
  const deps = await signed();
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
    trace.mockClear();
    deps.advance(SESSION_CACHE_SECONDS * 1000);
    expect(await deps.sessions.resolve(deps.request)).toEqual(resolved);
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
