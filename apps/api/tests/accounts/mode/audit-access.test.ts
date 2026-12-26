/** The audit trail's entries for who may get in: invites, resets, roles, removals, tokens and requests. */
import { expect, test } from 'bun:test';
import { addMember, PASSWORD, signIn } from '../../helpers/accounts';
import { entry, memberNamed, NEW_PASSWORD, requestAccess, staffed } from './audit.test-support';

test('an accepted invite link records the join and the sign-in, and a refused one nothing', async () => {
  const s = await staffed();
  const created = await s.api(s.ada, 'POST', '/admin/invites', {
    email: 'Dana@example.org',
    role: 'admin',
  });
  const path = new URL((await created.json()).url).pathname;
  expect(s.recorded()).toEqual([
    entry('invite_created', s.ada.member, {
      target: 'dana@example.org',
      detail: { role: 'admin' },
    }),
  ]);
  expect((await s.post(path, { name: 'Dana', password: 'short' })).status).toBe(400);
  expect(s.recorded()).toEqual([]);
  expect((await s.post(path, { name: 'Dana', password: PASSWORD })).status).toBe(303);
  const dana = memberNamed(s, 'dana@example.org');
  expect(s.recorded()).toEqual([
    entry('member_joined', dana, { detail: { how: 'link' } }),
    entry('sign_in', dana, { detail: { method: 'password' } }),
  ]);
  expect((await s.post(path, { name: 'Dana', password: PASSWORD })).status).toBe(410);
  expect(s.recorded()).toEqual([]);
});

test('an invite whose member could not be saved records no join', async () => {
  const s = await staffed();
  const invited = { email: 'dana@example.org', role: 'member' };
  const created = await s.api(s.ada, 'POST', '/admin/invites', invited);
  await addMember(s.deps, { name: 'Dana', email: invited.email });
  s.recorded();
  const path = new URL((await created.json()).url).pathname;
  expect((await s.post(path, { name: 'Dana', password: PASSWORD })).status).toBe(400);
  expect(s.recorded()).toEqual([]);
});

test('revoking an invite records its email once', async () => {
  const s = await staffed();
  const invited = { email: 'dana@example.org', role: 'member' };
  const { invite } = await (await s.api(s.ada, 'POST', '/admin/invites', invited)).json();
  s.recorded();
  const revoke = () => s.api(s.ada, 'DELETE', `/admin/invites/${invite.id}`);
  expect((await revoke()).status).toBe(204);
  expect((await revoke()).status).toBe(404);
  expect(s.recorded()).toEqual([
    entry('invite_revoked', s.ada.member, { target: 'dana@example.org' }),
  ]);
});

test('a reset link records the admin, and using it records the member', async () => {
  const s = await staffed();
  const created = await s.api(s.ada, 'POST', `/admin/members/${s.bea.id}/reset`);
  const path = new URL((await created.json()).url).pathname;
  expect((await s.post(path, { password: NEW_PASSWORD })).status).toBe(303);
  expect(s.recorded()).toEqual([
    entry('reset_link_created', s.ada.member, { target: 'bea@example.org' }),
    entry('password_changed', s.bea),
    entry('sign_in', s.bea, { detail: { method: 'password' } }),
  ]);
});

test('changing your own password records one line, and a wrong current one records none', async () => {
  const s = await staffed();
  const change = (current: string) =>
    s.api(s.ada, 'POST', '/me/password', { current, next: NEW_PASSWORD });
  expect((await change('not the password')).status).toBe(400);
  expect(s.recorded()).toEqual([]);
  expect((await change(PASSWORD)).status).toBe(204);
  expect(s.recorded()).toEqual([entry('password_changed', s.ada.member)]);
});

test('a role change records both roles, and refused or empty ones record nothing', async () => {
  const s = await staffed();
  const setRole = (id: string, role: string) =>
    s.api(s.ada, 'PUT', `/admin/members/${id}/role`, { role });
  expect((await setRole(s.ada.member.id, 'member')).status).toBe(409);
  expect((await setRole(s.bea.id, 'member')).status).toBe(200);
  expect(s.recorded()).toEqual([]);
  expect((await setRole(s.bea.id, 'admin')).status).toBe(200);
  expect(s.recorded()).toEqual([
    entry('role_changed', s.ada.member, {
      target: 'bea@example.org',
      detail: { from: 'member', to: 'admin' },
    }),
  ]);
});

test('removing a member with tokens and invites records one line', async () => {
  const s = await staffed();
  await s.api(s.ada, 'PUT', `/admin/members/${s.bea.id}/role`, { role: 'admin' });
  const bea = await signIn(s.deps, 'bea@example.org');
  await s.api(bea, 'POST', '/me/tokens', { name: 'Laptop', expiresAt: null });
  await s.api(bea, 'POST', '/admin/invites', { email: 'dana@example.org', role: 'member' });
  s.recorded();
  const remove = () => s.api(s.ada, 'DELETE', `/admin/members/${s.bea.id}`);
  expect((await remove()).status).toBe(204);
  expect((await remove()).status).toBe(404);
  expect(s.recorded()).toEqual([
    entry('member_removed', s.ada.member, { target: 'bea@example.org' }),
  ]);
});

test('agent tokens are recorded by name when created and revoked', async () => {
  const s = await staffed();
  const create = (name: string) => s.api(s.ada, 'POST', '/me/tokens', { name, expiresAt: null });
  expect((await create(' ')).status).toBe(400);
  const { info } = await (await create(' Laptop ')).json();
  const revoke = () => s.api(s.ada, 'DELETE', `/me/tokens/${info.id}`);
  expect((await revoke()).status).toBe(204);
  expect((await revoke()).status).toBe(404);
  expect(s.recorded()).toEqual([
    entry('agent_token_created', s.ada.member, { target: 'Laptop' }),
    entry('agent_token_revoked', s.ada.member, { target: 'Laptop' }),
  ]);
});

test('a decided access request records the decision, and its invite names no actor', async () => {
  const s = await staffed({ demo: true });
  const { path, id } = await requestAccess(s, s.ada);
  expect((await s.post(path)).status).toBe(409);
  expect(s.recorded()).toEqual([]);
  const decide = (action: string) => s.api(s.ada, 'POST', `/admin/access-requests/${id}/${action}`);
  expect((await decide('approve')).status).toBe(200);
  expect((await decide('decline')).status).toBe(409);
  expect((await s.post(path)).status).toBe(303);
  expect(s.recorded()).toEqual([
    entry('access_request_decided', s.ada.member, {
      target: 'rae@example.org',
      detail: { decision: 'approved' },
    }),
    entry('invite_created', null, { target: 'rae@example.org', detail: { role: 'member' } }),
  ]);
});
