/** Covers member listing, role changes, removal, reset links and immediate session invalidation. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import { statusFor } from '@openstudio/library/wire';
import { requestId } from 'hono/request-id';
import { createAgentToken, resolveAgentToken } from '../../../src/accounts/agent-tokens';
import { accountFailure } from '../../../src/accounts/http-errors';
import { RESET_MS, readLink } from '../../../src/accounts/links';
import type { Member } from '../../../src/accounts/types';
import { envelope, toAppError } from '../../../src/errors';
import { createRouter } from '../../../src/router';
import { accountRoutes } from '../../../src/routes/accounts';
import { adminRoutes } from '../../../src/routes/admin';
import { accountsDeps, addMember, setUp, signIn } from '../../helpers/accounts';

/** Starts a fresh migrated account server; callers close its database in their finalizer.
 * @throws Database, hashing and setup failures.
 */
async function fixture() {
  let time = Date.now();
  const deps = accountsDeps({ now: () => time });
  const admin = await setUp(deps);
  let actor: Member = admin;
  const app = createRouter();
  app.use(requestId());
  app.use(async (c, next) => {
    c.set('member', actor);
    await next();
  });
  app.route('/_studio/v1', accountRoutes(deps));
  app.route('/_studio/v1', adminRoutes(deps));
  app.doc31('/openapi.json', { openapi: '3.1.0', info: { title: 'Accounts', version: 'test' } });
  app.onError((error, c) => {
    const wire = statusFor(error, { conditional: false });
    if (wire) {
      const { status, ...failure } = wire;
      return c.json({ error: { ...failure, requestId: c.get('requestId') } }, status);
    }
    const failure = accountFailure(error) ?? toAppError(error);
    return c.json(envelope(failure, c.get('requestId')), failure.status);
  });
  return {
    deps,
    admin,
    app,
    actAs(member: Member) {
      actor = member;
    },
    advance(ms: number) {
      time += ms;
    },
    request(path: string, method = 'GET', body?: unknown) {
      return app.request(`/_studio/v1${path}`, {
        method,
        headers: {
          'x-request-id': 'account-test',
          ...(body === undefined
            ? {}
            : {
                'content-type': 'application/json',
              }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    },
  };
}

/** A fixture with the same service and request interfaces as a mounted account server. */
type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Asserts an entire success response, including an empty 204 body.
 * @throws Assertion errors when status or body differs.
 */
async function success(response: Response, status: number, body: unknown) {
  expect([response.status, status === 204 ? await response.text() : await response.json()]).toEqual(
    [status, body],
  );
}

/** Asserts the complete refusal envelope with exact safe copy.
 * @throws Assertion errors when status or envelope differs.
 */
async function refusal(
  response: Response,
  status: number,
  failure: { code: string; message: string; issues?: { path: string; message: string }[] },
) {
  expect([response.status, await response.json()]).toEqual([
    status,
    {
      error: { ...failure, requestId: 'account-test' },
    },
  ]);
}

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.deps.db.close());

it('GET /admin/members returns all members with activity, admins first', async () => {
  const bo = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  const amy = await addMember(f.deps, { name: 'Amy', email: 'amy@example.org' });
  await signIn(f.deps, bo.email);
  await success(await f.request('/admin/members'), 200, [
    { ...f.admin, createdAt: expect.any(Number), lastActiveAt: null },
    { ...amy, createdAt: expect.any(Number), lastActiveAt: null },
    { ...bo, createdAt: expect.any(Number), lastActiveAt: expect.any(Number) },
  ]);
});

it('a role change bypasses a previously signed cookie cache immediately', async () => {
  const bo = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  f.advance(6 * 60_000);
  const browser = await signIn(f.deps, bo.email);
  expect((await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie })))?.member).toEqual(
    bo,
  );
  await success(await f.request(`/admin/members/${bo.id}/role`, 'PUT', { role: 'admin' }), 200, {
    ...bo,
    role: 'admin',
  });
  expect((await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie })))?.member).toEqual({
    ...bo,
    role: 'admin',
  });
  await success(
    await f.request(`/admin/members/${bo.id}/role`, 'PUT', { role: 'member' }),
    200,
    bo,
  );
  expect((await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie })))?.member).toEqual(
    bo,
  );
});

it.each(['role', 'remove'])('cannot %s the last admin', async (action) => {
  await refusal(
    await f.request(
      `/admin/members/${f.admin.id}${action === 'role' ? '/role' : ''}`,
      action === 'role' ? 'PUT' : 'DELETE',
      action === 'role' ? { role: 'member' } : undefined,
    ),
    409,
    {
      code: 'last_admin',
      message: 'Make another member an admin first. A server needs at least one admin.',
    },
  );
  await success(await f.request('/me'), 200, { ...f.admin, workspace: 'Metro Desk' });
});

it('an admin can demote themself when another admin exists', async () => {
  await addMember(f.deps, { name: 'Bo', email: 'bo@example.org', role: 'admin' });
  await success(
    await f.request(`/admin/members/${f.admin.id}/role`, 'PUT', { role: 'member' }),
    200,
    { ...f.admin, role: 'member' },
  );
});

it.each([
  'self',
  'other',
])('removal of %s ends cached sessions and agent tokens', async (target) => {
  const bo = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org', role: 'admin' });
  const removed = target === 'self' ? f.admin : bo;
  f.advance(6 * 60_000);
  const browser = await signIn(f.deps, removed.email);
  const token = createAgentToken(
    f.deps.db,
    { userId: removed.id, name: 'Agent', expiresAt: null },
    f.deps.clock,
  );
  expect(resolveAgentToken(f.deps.db, token.token, f.deps.clock.now())).toEqual(removed);
  await success(await f.request(`/admin/members/${removed.id}`, 'DELETE'), 204, '');
  expect(await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie }))).toBeNull();
  expect(resolveAgentToken(f.deps.db, token.token, f.deps.clock.now())).toBeNull();
  f.actAs(target === 'self' ? bo : f.admin);
  await success(await f.request('/admin/members'), 200, [
    {
      ...(target === 'self' ? bo : f.admin),
      createdAt: expect.any(Number),
      lastActiveAt: null,
    },
  ]);
});

it('a reset returns a one-hour working URL and ends cached sessions and agent tokens at creation', async () => {
  const bo = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  f.advance(6 * 60_000);
  const browser = await signIn(f.deps, bo.email);
  const token = createAgentToken(
    f.deps.db,
    { userId: bo.id, name: 'Agent', expiresAt: null },
    f.deps.clock,
  );
  expect(resolveAgentToken(f.deps.db, token.token, f.deps.clock.now())).toEqual(bo);
  const response = await f.request(`/admin/members/${bo.id}/reset`, 'POST');
  const body: { url: string; expiresAt: number } = await response.clone().json();
  const code = body.url.split('/').at(-1) ?? '';
  expect(code).toMatch(/^[A-Za-z0-9_-]{22}$/);
  await success(response, 201, {
    url: `${f.deps.site.origin}/reset/${code}`,
    expiresAt: f.deps.clock.now() + RESET_MS,
  });
  expect(readLink(f.deps.db, 'reset', code, f.deps.clock.now())).toEqual({
    id: expect.stringMatching(/^[a-f0-9]{32}$/),
    kind: 'reset',
    email: null,
    role: null,
    userId: bo.id,
    createdBy: f.admin.id,
    createdAt: f.deps.clock.now(),
    expiresAt: f.deps.clock.now() + RESET_MS,
    usedAt: null,
  });
  expect(await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie }))).toBeNull();
  expect(resolveAgentToken(f.deps.db, token.token, f.deps.clock.now())).toBeNull();
});

it.each([
  ['', 'DELETE', undefined],
  ['/role', 'PUT', { role: 'admin' }],
  ['/reset', 'POST', undefined],
])('unknown member at %s returns 404', async (suffix, method, body) => {
  await refusal(await f.request(`/admin/members/missing${suffix}`, method, body), 404, {
    code: 'not_found',
    message: 'That member is no longer on this server.',
  });
});
