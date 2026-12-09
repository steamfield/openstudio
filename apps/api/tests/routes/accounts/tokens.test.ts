/** Covers one-time agent-token secrets, listing, expiry validation and ownership. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import { statusFor } from '@openstudio/library/wire';
import { requestId } from 'hono/request-id';
import type { AgentTokenInfo } from '../../../src/accounts/agent-tokens';
import { resolveAgentToken } from '../../../src/accounts/agent-tokens';
import { accountFailure } from '../../../src/accounts/http-errors';
import type { Member } from '../../../src/accounts/types';
import { envelope, toAppError } from '../../../src/errors';
import { createRouter } from '../../../src/router';
import { accountRoutes } from '../../../src/routes/accounts';
import { adminRoutes } from '../../../src/routes/admin';
import { accountsDeps, addMember, setUp } from '../../helpers/accounts';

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
  null,
  60_000,
])('creates, lists and revokes a token with expiry offset %j without leaking its secret', async (offset) => {
  await success(await f.request('/me/tokens'), 200, []);
  const expiresAt = offset === null ? null : f.deps.clock.now() + offset;
  const response = await f.request('/me/tokens', 'POST', { name: ' Claude on laptop ', expiresAt });
  const body: { token: string; info: AgentTokenInfo } = await response.clone().json();
  expect(body.token).toMatch(/^os_[A-Za-z0-9_-]{43}$/);
  expect(body.info.id).toMatch(/^[a-f0-9]{32}$/);
  await success(response, 201, {
    token: body.token,
    info: {
      id: body.info.id,
      name: 'Claude on laptop',
      createdAt: f.deps.clock.now(),
      lastUsedAt: null,
      expiresAt,
    },
  });
  await success(await f.request('/me/tokens'), 200, [body.info]);
  expect(resolveAgentToken(f.deps.db, body.token, f.deps.clock.now())).toEqual(f.admin);
  await success(await f.request(`/me/tokens/${body.info.id}`, 'DELETE'), 204, '');
  await success(await f.request('/me/tokens'), 200, []);
  expect(resolveAgentToken(f.deps.db, body.token, f.deps.clock.now())).toBeNull();
});

it('another member cannot list or delete the owner token', async () => {
  const created = await f.request('/me/tokens', 'POST', { name: 'Mine', expiresAt: null });
  const body: { token: string; info: AgentTokenInfo } = await created.json();
  const other = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  f.actAs(other);
  await success(await f.request('/me/tokens'), 200, []);
  await refusal(await f.request(`/me/tokens/${body.info.id}`, 'DELETE'), 404, {
    code: 'not_found',
    message: 'Resource not found.',
  });
  f.actAs(f.admin);
  await success(await f.request('/me/tokens'), 200, [body.info]);
});

it('an unknown token returns 404', async () => {
  await refusal(await f.request(`/me/tokens/${'0'.repeat(32)}`, 'DELETE'), 404, {
    code: 'not_found',
    message: 'Resource not found.',
  });
});

it.each([-1, 0])('refuses a token expiry %i milliseconds from now', async (offset) => {
  await refusal(
    await f.request('/me/tokens', 'POST', {
      name: 'Token',
      expiresAt: f.deps.clock.now() + offset,
    }),
    400,
    {
      code: 'invalid_input',
      message: 'Choose a time in the future.',
      issues: [{ path: 'expiresAt', message: 'Choose a time in the future.' }],
    },
  );
  await success(await f.request('/me/tokens'), 200, []);
});

it.each(['', 't'.repeat(61)])('refuses invalid token name %j', async (name) => {
  const message = 'Name the token with 1 to 60 characters, such as "Claude on my laptop".';
  await refusal(await f.request('/me/tokens', 'POST', { name, expiresAt: null }), 400, {
    code: 'invalid_input',
    message: message,
    issues: [{ path: 'name', message }],
  });
});
