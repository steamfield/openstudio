/** Mail delivery is an external boundary. Create real one-time links and inspect the outgoing envelopes. */
import { afterEach, beforeEach, expect, it } from 'bun:test';
import { INVITE_MS, RESET_MS, readLink } from '../../../src/accounts/links';
import type { LinkMessage } from '../../../src/accounts/mail';
import { addMember, signIn } from '../../helpers/accounts';
import { type Fixture, fixture, success } from './fixture';

let f: Fixture;
const outbox: LinkMessage[] = [];
beforeEach(async () => {
  f = await fixture();
  outbox.length = 0;
  f.deps.mail = async (message) => {
    outbox.push(message);
    return 'sent';
  };
});
afterEach(() => f.deps.db.close());

it('emails the normalized invite recipient the same expiring link the admin can copy', async () => {
  const response = await f.request('/admin/invites', 'POST', {
    email: ' Sam@Example.org ',
    role: 'member',
  });
  const { url } = (await response.clone().json()) as { url: string };
  const invite = readLink(f.deps.db, 'invite', url.split('/').at(-1) ?? '', f.deps.clock.now());
  expect(invite?.email).toBe('sam@example.org');
  const expiresAt = f.deps.clock.now() + INVITE_MS;
  await success(response, 201, { url, expiresAt, invite, delivery: 'sent' });
  expect(outbox).toEqual([{ kind: 'invite', to: 'sam@example.org', url, expiresAt }]);
});

it('a failed reset email still ends access and returns a usable link for the correct member', async () => {
  const member = await addMember(f.deps, { name: 'Bea', email: 'bea@example.org' });
  const browser = await signIn(f.deps, member.email);
  f.deps.mail = async (message) => {
    outbox.push(message);
    return 'failed';
  };
  const response = await f.request(`/admin/members/${member.id}/reset`, 'POST');
  const { url } = (await response.clone().json()) as { url: string };
  const expiresAt = f.deps.clock.now() + RESET_MS;
  await success(response, 201, { url, expiresAt, delivery: 'failed' });
  expect(outbox).toEqual([{ kind: 'reset', to: 'bea@example.org', url, expiresAt }]);
  expect(
    readLink(f.deps.db, 'reset', url.split('/').at(-1) ?? '', f.deps.clock.now())?.userId,
  ).toBe(member.id);
  expect(await f.deps.sessions.resolve(new Headers({ cookie: browser.cookie }))).toBeNull();
});

it('invalid or unauthorized invitations and resets never reach the transport', async () => {
  const send = (email: string) => f.request('/admin/invites', 'POST', { email, role: 'member' });
  expect((await send('broken')).status).toBe(400);
  expect((await f.request('/admin/members/missing/reset', 'POST')).status).toBe(404);
  f.actAs(await addMember(f.deps, { name: 'Bea', email: 'bea@example.org' }));
  expect((await f.request(`/admin/members/${f.admin.id}/reset`, 'POST')).status).toBe(403);
  expect((await send('sam@example.org')).status).toBe(403);
  expect(outbox).toEqual([]);
});
