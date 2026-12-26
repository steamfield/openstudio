/** Covers profile reads, renames and password changes through the account HTTP endpoints. */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { insertMember, removeMember } from '../../../src/accounts/users';
import { addMember, PASSWORD, signIn } from '../../helpers/accounts';
import { type Fixture, fixture, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.deps.db.close());

it('GET /me returns the latest whole profile and workspace', async () => {
  await success(await f.request('/me'), 200, {
    ...f.admin,
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: true,
  });
});

it('PUT /me trims and persists a name even with a stale request member', async () => {
  const profile = {
    ...f.admin,
    name: 'Ada Lovelace',
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: true,
  };
  await success(await f.request('/me', 'PUT', { name: ' Ada Lovelace ' }), 200, profile);
  await success(await f.request('/me'), 200, profile);
});

it('POST /me/password replaces the password, ends other sessions and returns a live cookie', async () => {
  const first = await signIn(f.deps, f.admin.email);
  const second = await signIn(f.deps, f.admin.email);
  const response = await f.request('/me/password', 'POST', {
    current: PASSWORD,
    next: 'a new long password',
  });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  expect(cookie).toMatch(/__Host-openstudio_session=/);
  await success(response, 204, '');
  expect(await f.deps.sessions.resolve(new Headers({ cookie: first.cookie }))).toBeNull();
  expect(await f.deps.sessions.resolve(new Headers({ cookie: second.cookie }))).toBeNull();
  const current = await f.deps.sessions.resolve(new Headers({ cookie }));
  expect(current).toEqual({
    member: f.admin,
    sessionId: expect.any(String),
    expiresAt: expect.any(Number),
    csrf: expect.any(String),
    responseHeaders: expect.any(Headers),
  });
  expect(await f.deps.sessions.signIn({ email: f.admin.email, password: PASSWORD })).toEqual({
    kind: 'mismatch',
  });
  expect(
    await f.deps.sessions.signIn({ email: f.admin.email, password: 'a new long password' }),
  ).toEqual({
    kind: 'signed-in',
    member: f.admin,
    headers: expect.any(Headers),
  });
});

it('a wrong current password is a field refusal and leaves the password usable', async () => {
  await refusal(
    await f.request('/me/password', 'POST', { current: 'wrong', next: 'a new long password' }),
    400,
    {
      code: 'invalid_input',
      message: "That isn't your current password.",
      issues: [{ path: 'current', message: "That isn't your current password." }],
    },
  );
  expect(await f.deps.sessions.signIn({ email: f.admin.email, password: PASSWORD })).toEqual({
    kind: 'signed-in',
    member: f.admin,
    headers: expect.any(Headers),
  });
});

it('a member who never had a password is told how to get one, and it costs no attempt', async () => {
  const member = insertMember(
    f.deps.db,
    { name: 'Bo', email: 'bo@example.org', role: 'member' },
    f.deps.clock,
  );
  f.actAs(member);
  await success(await f.request('/me'), 200, {
    ...member,
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: false,
  });
  for (let attempt = 0; attempt < 6; attempt++)
    await refusal(
      await f.request('/me/password', 'POST', { current: PASSWORD, next: 'a new long password' }),
      403,
      {
        code: 'forbidden',
        message: "You don't have a password here yet. Ask an admin for a reset link to set one.",
      },
    );
});

it('password checks respect the sign-in budget and Retry-After', async () => {
  for (let attempt = 0; attempt < 4; attempt++) {
    await f.deps.sessions.signIn({ email: f.admin.email, password: 'wrong' });
  }
  const response = await f.request('/me/password', 'POST', {
    current: PASSWORD,
    next: 'a new long password',
  });
  expect(response.headers.get('Retry-After')).toBe('5');
  await refusal(response, 429, {
    code: 'too_many_requests',
    message: 'Too many attempts. Wait a few minutes and try again.',
  });
});

describe('profile field validation', () => {
  it.each([
    ['', 'Enter a name.'],
    [' '.repeat(3), 'Enter a name.'],
    ['a'.repeat(101), 'Use a name of 100 characters or fewer.'],
  ])('rejects the invalid name %j', async (name, message) => {
    await refusal(await f.request('/me', 'PUT', { name }), 400, {
      code: 'invalid_input',
      message: message,
      issues: [{ path: 'name', message }],
    });
    await success(await f.request('/me'), 200, {
      ...f.admin,
      workspace: 'Metro Desk',
      passwords: true,
      hasPassword: true,
    });
  });
  it.each(['short', 'p'.repeat(257)])('rejects an invalid next password %j', async (next) => {
    const message =
      next.length < 12
        ? 'Use a password of at least 12 characters.'
        : 'Use a password of 256 characters or fewer.';
    await refusal(await f.request('/me/password', 'POST', { current: PASSWORD, next }), 400, {
      code: 'invalid_input',
      message: message,
      issues: [{ path: 'next', message }],
    });
  });
});

it.each([
  ['/me', 'GET', undefined],
  ['/me', 'PUT', { name: 'New' }],
  ['/me/password', 'POST', { current: PASSWORD, next: 'a new long password' }],
])('%s %s refuses a member removed since authentication', async (path, method, body) => {
  const member = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  f.actAs(member);
  removeMember(f.deps.db, member.id, f.deps.sessions.accessChanged);
  await refusal(await f.request(path, method, body), 404, {
    code: 'not_found',
    message: 'That member is no longer on this server.',
  });
});
