/** Exercises the accounts client and member/link helpers against a real accounts server. */
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { accountsServer } from '../test/local-server';
import { AccountError, createAccountsApi } from './api';

/** Opens the real page credential used by the accounts client. */
async function client() {
  const { token } = await openStore();
  if (!token) throw new Error('The accounts client needs a server token.');
  return createAccountsApi({ base: location.origin, fetch: globalThis.fetch, token });
}

test('Ada reads profiles and members, manages tokens and invites, and resets an added member', async () => {
  const server = await accountsServer();
  const api = await client();
  const me = await api.me();
  expect(me).toEqual({
    id: expect.any(String),
    name: 'Ada',
    email: 'ada@example.org',
    role: 'admin',
    workspace: 'Metro Desk',
  });
  const members = await api.listMembers();
  expect(members).toEqual([
    {
      id: me.id,
      name: 'Ada',
      email: 'ada@example.org',
      role: 'admin',
      createdAt: expect.any(Number),
      lastActiveAt: expect.any(Number),
    },
    {
      id: expect.any(String),
      name: 'Bea',
      email: 'bea@example.org',
      role: 'member',
      createdAt: expect.any(Number),
      lastActiveAt: null,
    },
  ]);
  expect(await api.listTokens()).toEqual([]);
  const created = await api.createToken({ name: 'Claude', expiresAt: null });
  expect(created).toEqual({
    token: expect.any(String),
    info: {
      id: expect.any(String),
      name: 'Claude',
      createdAt: expect.any(Number),
      lastUsedAt: null,
      expiresAt: null,
    },
  });
  expect(await api.listTokens()).toEqual([created.info]);
  expect(await api.revokeToken(created.info.id)).toBeUndefined();
  expect(await api.listTokens()).toEqual([]);
  expect(await api.listInvites()).toEqual([]);
  const invite = await api.createInvite({ email: 'cy@example.org', role: 'admin' });
  expect(invite).toEqual({
    url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/invite\/[A-Za-z0-9_-]{22}$/),
    expiresAt: expect.any(Number),
    invite: {
      id: expect.any(String),
      kind: 'invite',
      email: 'cy@example.org',
      role: 'admin',
      userId: null,
      createdBy: me.id,
      createdAt: expect.any(Number),
      expiresAt: invite.expiresAt,
      usedAt: null,
    },
  });
  expect(await api.listInvites()).toEqual([invite.invite]);
  expect(await api.revokeInvite(invite.invite.id)).toBeUndefined();
  expect(await api.listInvites()).toEqual([]);
  expect(
    await server.useLink(invite.url, { name: 'Cy', password: server.accounts.member.password }),
  ).toEqual({ status: 410, location: null });

  const credentials = await server.addMember({
    name: 'Cara',
    email: 'cara@example.org',
    role: 'member',
  });
  expect(credentials).toEqual({
    email: 'cara@example.org',
    password: server.accounts.member.password,
  });
  const withCara = await api.listMembers();
  const cara = withCara.find((member) => member.email === credentials.email);
  if (!cara) throw new Error('The invited member was not listed.');
  expect(withCara).toEqual([
    { ...members[0], lastActiveAt: expect.any(Number) },
    members[1],
    {
      id: cara.id,
      name: 'Cara',
      email: credentials.email,
      role: 'member',
      createdAt: expect.any(Number),
      lastActiveAt: null,
    },
  ]);
  expect(await api.changeRole(cara.id, 'admin')).toEqual({
    id: cara.id,
    name: 'Cara',
    email: credentials.email,
    role: 'admin',
  });
  const reset = await api.createReset(cara.id);
  expect(reset).toEqual({
    url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/reset\/[A-Za-z0-9_-]{22}$/),
    expiresAt: expect.any(Number),
  });
  expect(await server.useLink(reset.url, { password: 'a replacement password' })).toEqual({
    status: 303,
    location: '/',
  });
  expect(await server.useLink(reset.url, { password: 'a replacement password' })).toEqual({
    status: 410,
    location: null,
  });
  expect(await api.removeMember(cara.id)).toBeUndefined();
  expect(await api.listMembers()).toEqual([
    { ...members[0], lastActiveAt: expect.any(Number) },
    members[1],
  ]);
  await expect(
    api.changePassword({ current: server.accounts.admin.password, next: 'short' }),
  ).rejects.toMatchObject({
    name: 'AccountError',
    code: 'invalid_input',
    field: 'next',
    message: 'Use a password of at least 12 characters.',
  });
  await expect(api.createInvite({ email: 'bea', role: 'member' })).rejects.toEqual(
    new AccountError('Enter an email address like dana@example.org.', 'invalid_input', 'email'),
  );
  await expect(api.createInvite({ email: 'bea@example.org', role: 'member' })).rejects.toEqual(
    new AccountError('Someone on this server already uses that email.', 'email_taken'),
  );
  expect(
    await api.changePassword({
      current: server.accounts.admin.password,
      next: 'a replacement password',
    }),
  ).toBeUndefined();
  expect(await api.me()).toEqual(me);
});

test('the member fixture signs in Bea, uses her page tag, and preserves access refusals', async () => {
  const server = await accountsServer({ as: 'member' });
  const api = await client();
  expect(await api.me()).toEqual({
    id: expect.any(String),
    name: 'Bea',
    email: 'bea@example.org',
    role: 'member',
    workspace: 'Metro Desk',
  });
  await expect(api.listMembers()).rejects.toEqual(
    new ForbiddenError('Your role does not allow this.'),
  );
  const created = await api.createToken({ name: 'Bea token', expiresAt: null });
  expect(await api.listTokens()).toEqual([created.info]);
  await server.signOut(server.accounts.member.email);
  await expect(api.me()).rejects.toEqual(new SignedOutError('Signed out. Sign in again to save.'));
});
