/** Checks every account operation's schema, documented entry point and refusal statuses. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import { statusFor } from '@openstudio/library/wire';
import { requestId } from 'hono/request-id';
import { accountFailure } from '../../../src/accounts/http-errors';
import type { Member } from '../../../src/accounts/types';
import { envelope, toAppError } from '../../../src/errors';
import { createRouter } from '../../../src/router';
import { accountRoutes } from '../../../src/routes/accounts';
import { adminRoutes } from '../../../src/routes/admin';
import { accountsDeps, addMember, PASSWORD, setUp } from '../../helpers/accounts';

const missingId = '0'.repeat(32);
const routes = [
  { path: '/me', method: 'GET', operation: 'getMe' },
  { path: '/me', method: 'PUT', operation: 'renameMe', body: { name: 'New' } },
  {
    path: '/me/password',
    method: 'POST',
    operation: 'changeMyPassword',
    body: { current: PASSWORD, next: 'new long password' },
  },
  { path: '/me/tokens', method: 'GET', operation: 'listMyTokens' },
  {
    path: '/me/tokens',
    method: 'POST',
    operation: 'createMyToken',
    body: { name: 'Agent', expiresAt: null },
  },
  { path: `/me/tokens/${missingId}`, method: 'DELETE', operation: 'revokeMyToken' },
  { path: '/admin/members', method: 'GET', operation: 'listMembers' },
  {
    path: `/admin/members/${missingId}/role`,
    method: 'PUT',
    operation: 'changeMemberRole',
    body: { role: 'member' },
  },
  { path: `/admin/members/${missingId}`, method: 'DELETE', operation: 'removeMember' },
  { path: `/admin/members/${missingId}/reset`, method: 'POST', operation: 'resetMemberPassword' },
  { path: '/admin/invites', method: 'GET', operation: 'listInvites' },
  {
    path: '/admin/invites',
    method: 'POST',
    operation: 'createInvite',
    body: { email: 'new@example.org', role: 'member' },
  },
  { path: `/admin/invites/${missingId}`, method: 'DELETE', operation: 'revokeInvite' },
];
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

it.each(routes)('$method $path refuses unknown query keys', async ({ path, method, body }) => {
  await refusal(await f.request(`${path}?extra=1`, method, body), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [{ path: 'query', message: 'Unrecognized key: "extra"' }],
  });
});

it.each(
  routes.filter((route) => route.body !== undefined),
)('$method $path refuses unknown body keys', async ({ path, method, body }) => {
  await refusal(await f.request(path, method, { ...body, extra: true }), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [{ path: 'json', message: 'Unrecognized key: "extra"' }],
  });
});

it.each(routes.filter((route) => route.body !== undefined))('$method $path requires JSON', async ({
  path,
  method,
}) => {
  const response = await f.app.request(`/_studio/v1${path}`, {
    method,
    headers: { 'content-type': 'text/plain', 'x-request-id': 'account-test' },
    body: 'not JSON',
  });
  await refusal(response, 415, {
    code: 'unsupported_media_type',
    message: 'Expected a JSON body.',
  });
});

it.each(
  routes.filter((route) => route.body !== undefined),
)('$method $path refuses malformed JSON', async ({ path, method }) => {
  const response = await f.app.request(`/_studio/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-request-id': 'account-test' },
    body: '{bad',
  });
  await refusal(response, 400, { code: 'bad_request', message: 'Invalid request.' });
});

it.each(
  routes.filter((route) => route.path.includes(missingId)),
)('$method $path refuses malformed path ids', async ({ path, method, body }) => {
  await refusal(await f.request(path.replace(missingId, 'bad!'), method, body), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [{ path: 'param.id', message: expect.any(String) }],
  });
});

it.each(
  routes.filter((route) => route.path.startsWith('/admin/')),
)('$method $path refuses a non-admin', async ({ path, method, body }) => {
  f.actAs(await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' }));
  await refusal(await f.request(path, method, body), 403, {
    code: 'forbidden',
    message: 'Your role does not allow this.',
  });
});

it.each(routes)('$method $path maps unexpected storage failures to 500', async ({
  path,
  method,
  body,
}) => {
  f.deps.db.close();
  await refusal(await f.request(path, method, body), 500, {
    code: 'internal',
    message: 'Internal server error.',
  });
});

it.each([
  ['/me', 'PUT', { name: 42 }, 'name'],
  ['/me', 'PUT', {}, 'name'],
  ['/me/password', 'POST', { current: null, next: PASSWORD }, 'current'],
  ['/me/password', 'POST', { current: PASSWORD }, 'next'],
  ['/me/tokens', 'POST', { name: 'Agent', expiresAt: 'tomorrow' }, 'expiresAt'],
  ['/me/tokens', 'POST', { name: 'Agent' }, 'expiresAt'],
  [`/admin/members/${missingId}/role`, 'PUT', { role: 'owner' }, 'role'],
  ['/admin/invites', 'POST', { email: 'new@example.org', role: 'owner' }, 'role'],
  ['/admin/invites', 'POST', { email: null, role: 'member' }, 'email'],
])('%s refuses invalid field %s %j', async (path, method, body, field) => {
  await refusal(await f.request(path, method, body), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [{ path: `json.${field}`, message: expect.any(String) }],
  });
});

it('/openapi.json lists every account operation id at its HTTP entry point', async () => {
  const response = await f.app.request('/openapi.json');
  const body: { paths: Record<string, Record<string, { operationId: string }>> } = await response
    .clone()
    .json();
  const operations = Object.entries(body.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, value]) => [
      method.toUpperCase(),
      path,
      value.operationId,
    ]),
  );
  expect(operations.sort()).toEqual(
    routes
      .map(({ method, path, operation }) => [
        method,
        `/_studio/v1${path.replace(missingId, '{id}')}`,
        operation,
      ])
      .sort(),
  );
  await success(response, 200, body);
});
