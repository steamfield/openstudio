/** Exercises password limits through the real setup, link and account endpoints. */
import { expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { APIError } from 'better-auth/api';
import { createInvite, createReset } from '../../../src/accounts/links';
import { workspaceName } from '../../../src/accounts/setup';
import type { Member } from '../../../src/accounts/types';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { PASSWORD, SETUP_CODE, signIn } from '../../helpers/accounts';
import { expectPage, expectSignedIn, pages, setupHtml } from '../../pages/fixtures';

const password = 'p'.repeat(256);
const admin: Omit<Member, 'id'> = { name: 'Ada', email: 'ada@example.org', role: 'admin' };
const setup = { code: SETUP_CODE, ...admin, password, workspace: 'Metro Desk' };

test('setup accepts a 256-character password and it signs in again', async () => {
  const f = await pages({ setup: false });
  await expectSignedIn(f, await f.post('/setup', setup), '/', admin);
  expect([workspaceName(f.deps.db), f.deps.setupFile.contents]).toEqual(['Metro Desk', null]);
  await expectSignedIn(f, await f.post('/sign-in', { email: admin.email, password }), '/', admin);
});

test('invite acceptance accepts a 256-character password and it signs in again', async () => {
  const f = await pages();
  if (!f.admin) throw new Error('The invite needs an admin.');
  const { code } = createInvite(
    f.deps.db,
    { email: 'dana@example.org', role: 'member', createdBy: f.admin.id },
    f.deps.clock,
  );
  const member: Omit<Member, 'id'> = { name: 'Dana', email: 'dana@example.org', role: 'member' };
  await expectSignedIn(
    f,
    await f.post(`/invite/${code}`, { name: member.name, password }),
    '/',
    member,
  );
  await expectSignedIn(f, await f.post('/sign-in', { email: member.email, password }), '/', member);
});

test('reset accepts a 256-character password and it signs in again', async () => {
  const f = await pages();
  if (!f.admin) throw new Error('The reset needs an admin.');
  const { code } = createReset(
    f.deps.db,
    { userId: f.admin.id, createdBy: f.admin.id },
    f.deps.clock,
  );
  await expectSignedIn(f, await f.post(`/reset/${code}`, { password }), '/', admin);
  expect(await f.deps.sessions.signIn({ email: admin.email, password: PASSWORD })).toEqual({
    kind: 'mismatch',
  });
  await expectSignedIn(f, await f.post('/sign-in', { email: admin.email, password }), '/', admin);
});

test('POST /me/password accepts a 256-character password and it signs in again', async () => {
  const f = await pages();
  const browser = await signIn(f.deps, admin.email);
  const app = createApp({
    mode: 'accounts',
    accounts: f.deps,
    site: f.deps.site,
    token: '',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const response = await app.request(`${f.deps.site.origin}/_studio/v1/me/password`, {
    method: 'POST',
    headers: {
      host: f.deps.site.host,
      origin: f.deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ current: PASSWORD, next: password }),
  });
  expect([response.status, await response.text()]).toEqual([204, '']);
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  expect((await f.deps.sessions.resolve(new Headers({ cookie })))?.member).toEqual(browser.member);
  expect(await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie }))).toBeNull();
  expect(await f.deps.sessions.signIn({ email: admin.email, password: PASSWORD })).toEqual({
    kind: 'mismatch',
  });
  await expectSignedIn(f, await f.post('/sign-in', { email: admin.email, password }), '/', admin);
});

test('setup refuses a 257-character password with the 256 sentence before saving anything', async () => {
  const f = await pages({ setup: false });
  const submitted = { ...setup, password: 'p'.repeat(257) };
  await expectPage(
    await f.post('/setup', submitted),
    400,
    setupHtml({
      values: submitted,
      field: 'password',
      message: 'Use a password of 256 characters or fewer.',
    }),
  );
  expect([
    f.deps.db.prepare('SELECT * FROM "user"').all(),
    workspaceName(f.deps.db),
    f.deps.setupFile.contents,
  ]).toEqual([[], null, SETUP_CODE]);
});

test('sign-in treats a password above the maximum as a credential mismatch', async () => {
  const f = await pages();
  if (!f.admin) throw new Error('The sign-in needs an admin.');
  expect(await f.deps.sessions.signIn({ email: admin.email, password: 'p'.repeat(257) })).toEqual({
    kind: 'mismatch',
  });
  expect(await f.deps.sessions.signIn({ email: admin.email, password: PASSWORD })).toEqual({
    kind: 'signed-in',
    member: f.admin,
    headers: expect.any(Headers),
  });
});

test('sign-in propagates unrelated Better Auth APIErrors', async () => {
  const f = await pages();
  // A stored ban reaches Better Auth's own session hook without rewriting its answer.
  if (!f.admin) throw new Error('The ban needs an admin.');
  f.deps.db.prepare('UPDATE "user" SET banned = 1 WHERE id = ?').run(f.admin.id);
  await expect(
    f.deps.sessions.signIn({ email: admin.email, password: PASSWORD }),
  ).rejects.toBeInstanceOf(APIError);
  await expect(
    f.deps.sessions.signIn({ email: admin.email, password: PASSWORD }),
  ).rejects.toMatchObject({
    body: {
      code: 'BANNED_USER',
      message:
        'You have been banned from this application. Please contact support if you believe this is an error.',
    },
  });
});
