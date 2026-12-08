/** Covers invite creation, normalized email, open lists, revocation and duplicate members. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import { statusFor } from '@openstudio/library/wire';
import { requestId } from 'hono/request-id';
import { accountFailure } from '../../../src/accounts/http-errors';
import { consumeLink, INVITE_MS, type Link, readLink } from '../../../src/accounts/links';
import type { Member } from '../../../src/accounts/types';
import { envelope, toAppError } from '../../../src/errors';
import { createRouter } from '../../../src/router';
import { accountRoutes } from '../../../src/routes/accounts';
import { adminRoutes } from '../../../src/routes/admin';
import { accountsDeps, setUp } from '../../helpers/accounts';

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

it.each([
  'admin',
  'member',
])('creates a working invite carrying the email and %s role', async (role) => {
  await success(await f.request('/admin/invites'), 200, []);
  const response = await f.request('/admin/invites', 'POST', { email: ' NEW@Example.org ', role });
  const body: { url: string; expiresAt: number; invite: Link } = await response.clone().json();
  const code = body.url.split('/').at(-1) ?? '';
  expect(code).toMatch(/^[A-Za-z0-9_-]{22}$/);
  const invite: Link = {
    id: body.invite.id,
    kind: 'invite',
    email: 'new@example.org',
    role,
    userId: null,
    createdBy: f.admin.id,
    createdAt: f.deps.clock.now(),
    expiresAt: f.deps.clock.now() + INVITE_MS,
    usedAt: null,
  };
  expect(invite.id).toMatch(/^[a-f0-9]{32}$/);
  await success(response, 201, {
    url: `${f.deps.site.origin}/invite/${code}`,
    expiresAt: invite.expiresAt,
    invite,
  });
  expect(readLink(f.deps.db, 'invite', code, f.deps.clock.now())).toEqual(invite);
  await success(await f.request('/admin/invites'), 200, [invite]);
  await success(await f.request(`/admin/invites/${invite.id}`, 'DELETE'), 204, '');
  await success(await f.request('/admin/invites'), 200, []);
  expect(readLink(f.deps.db, 'invite', code, f.deps.clock.now())).toBeNull();
});

it('lists only live unused invites, newest first', async () => {
  const create = async (email: string) => {
    const response = await f.request('/admin/invites', 'POST', { email, role: 'member' });
    const body: { url: string; invite: Link } = await response.json();
    return body;
  };
  const expired = await create('expired@example.org');
  f.advance(INVITE_MS);
  const used = await create('used@example.org');
  consumeLink(f.deps.db, 'invite', used.url.split('/').at(-1) ?? '', f.deps.clock.now());
  f.advance(1);
  const earlier = await create('earlier@example.org');
  f.advance(1);
  const latest = await create('latest@example.org');
  expect(
    readLink(f.deps.db, 'invite', expired.url.split('/').at(-1) ?? '', f.deps.clock.now()),
  ).toBeNull();
  await success(await f.request('/admin/invites'), 200, [latest.invite, earlier.invite]);
});

it('an existing member email is a 409 even with case and spaces', async () => {
  await refusal(
    await f.request('/admin/invites', 'POST', { email: ' ADA@Example.org ', role: 'member' }),
    409,
    { code: 'email_taken', message: 'Someone on this server already uses that email.' },
  );
  await success(await f.request('/admin/invites'), 200, []);
});

it('bad email is a field refusal', async () => {
  const message = 'Enter an email address like dana@example.org.';
  await refusal(
    await f.request('/admin/invites', 'POST', { email: 'not an email', role: 'member' }),
    400,
    { code: 'invalid_input', message: message, issues: [{ path: 'email', message }] },
  );
});

it('an unknown invite returns 404', async () => {
  await refusal(await f.request(`/admin/invites/${'0'.repeat(32)}`, 'DELETE'), 404, {
    code: 'not_found',
    message: 'Resource not found.',
  });
});
