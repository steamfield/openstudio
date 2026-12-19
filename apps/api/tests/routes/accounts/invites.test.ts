/** Covers invite creation, normalized email, open lists, revocation and duplicate members. */

import { afterEach, beforeEach, expect, it } from 'bun:test';
import { consumeLink, INVITE_MS, type Link, readLink } from '../../../src/accounts/links';
import { type Fixture, fixture, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.deps.db.close());

it.each(['admin', 'member'])(
  'creates a working invite carrying the email and %s role',
  async (role) => {
    await success(await f.request('/admin/invites'), 200, []);
    const response = await f.request('/admin/invites', 'POST', {
      email: ' NEW@Example.org ',
      role,
    });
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
  },
);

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
