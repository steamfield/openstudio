/** Checks every account operation's schema, documented entry point and refusal statuses. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import { addMember, PASSWORD } from '../../helpers/accounts';
import { type Fixture, fixture, refusal, success } from './fixture';

const missingId = '0'.repeat(32);
const routes = [
  { path: '/admin/sign-in', method: 'GET', operation: 'getSignInSettings' },
  {
    path: '/admin/sign-in',
    method: 'PUT',
    operation: 'setSignInEnabled',
    body: { enabled: false },
  },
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

it.each(routes.filter((route) => route.body !== undefined))(
  '$method $path refuses unknown body keys',
  async ({ path, method, body }) => {
    await refusal(await f.request(path, method, { ...body, extra: true }), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [{ path: 'json', message: 'Unrecognized key: "extra"' }],
    });
  },
);

it.each(routes.filter((route) => route.body !== undefined))(
  '$method $path requires JSON',
  async ({ path, method }) => {
    const response = await f.app.request(`/_studio/v1${path}`, {
      method,
      headers: { 'content-type': 'text/plain', 'x-request-id': 'account-test' },
      body: 'not JSON',
    });
    await refusal(response, 415, {
      code: 'unsupported_media_type',
      message: 'Expected a JSON body.',
    });
  },
);

it.each(routes.filter((route) => route.body !== undefined))(
  '$method $path refuses malformed JSON',
  async ({ path, method }) => {
    const response = await f.app.request(`/_studio/v1${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-request-id': 'account-test' },
      body: '{bad',
    });
    await refusal(response, 400, { code: 'bad_request', message: 'Invalid request.' });
  },
);

it.each(routes.filter((route) => route.path.includes(missingId)))(
  '$method $path refuses malformed path ids',
  async ({ path, method, body }) => {
    await refusal(await f.request(path.replace(missingId, 'bad!'), method, body), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [{ path: 'param.id', message: expect.any(String) }],
    });
  },
);

it.each(routes.filter((route) => route.path.startsWith('/admin/')))(
  '$method $path refuses a non-admin',
  async ({ path, method, body }) => {
    f.actAs(await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' }));
    await refusal(await f.request(path, method, body), 403, {
      code: 'forbidden',
      message: 'Your role does not allow this.',
    });
  },
);

it.each(routes)(
  '$method $path maps unexpected storage failures to 500',
  async ({ path, method, body }) => {
    f.deps.db.close();
    await refusal(await f.request(path, method, body), 500, {
      code: 'internal',
      message: 'Internal server error.',
    });
  },
);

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
