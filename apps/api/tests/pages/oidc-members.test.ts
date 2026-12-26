/**
 * Who organization sign-in lets in: the email a provider vouches for in its ID token or UserInfo,
 * new members by invite or allowed domain, and people an admin removed.
 */
import { expect, test } from 'bun:test';
import {
  consumeLink,
  createInvite,
  createReset,
  INVITE_MS,
  revokeInvite,
} from '../../src/accounts/links';
import type { Role } from '../../src/accounts/types';
import { removeMember } from '../../src/accounts/users';
import { PASSWORD } from '../helpers/accounts';
import {
  ADA,
  begin,
  callback,
  type Organization,
  organization,
  REJECTED,
  refusal,
  STRANGER,
  sessionFrom,
  signInAs,
  UNAVAILABLE,
  UNVERIFIED,
} from './oidc.test-support';
import type { ProviderIdentity, ProviderOptions } from './oidc-provider';

const TRUSTING = { trustEmail: true } as const;
const OPEN_DOMAIN = { allowedDomains: ['example.org'] };
const BO = { sub: 'bo-subject', email: 'bo@example.org', email_verified: true };
const ADA_MEMBER = { name: 'Ada', email: 'ada@example.org', role: 'admin' as Role };
const BO_MEMBER = { name: 'bo', email: 'bo@example.org', role: 'member' as Role };
const NO_USERINFO = { metadata: () => ({ userinfo_endpoint: undefined }) };

/** Every member's name, email and role, by email. */
function members(o: Organization) {
  return o.deps.db.prepare('SELECT name, email, role FROM "user" ORDER BY email').all();
}

/** The member a sign-in's cookies belong to, without their id. */
async function signedInMember(o: Organization, response: Response) {
  const member = (await sessionFrom(o, response)).signedIn?.member;
  return member && { name: member.name, email: member.email, role: member.role };
}

/** Invites `email` the way the admin page does. */
function invite(o: Organization, email: string, role: Role = 'member') {
  const createdBy = o.admin?.id ?? '';
  return createInvite(o.deps.db, { email, role, createdBy }, o.deps.clock);
}

/** Removes the member with this email the way the admin page does. */
function remove(o: Organization, email: string) {
  const row = o.deps.db
    .prepare<{ id: string }, [string]>('SELECT id FROM "user" WHERE email = ?')
    .get(email);
  removeMember(o.deps.db, row?.id ?? '', o.deps.sessions.accessChanged);
}

/** Signs Bo in through his email's allowed domain, then removes him. */
async function removedBo() {
  const o = await organization({ settings: OPEN_DOMAIN });
  expect(await signedInMember(o, await signInAs(o, BO))).toEqual(BO_MEMBER);
  remove(o, BO.email);
  return o;
}

test.each<[string, ProviderIdentity]>([
  [
    'the ID token has the email and UserInfo its verification',
    {
      sub: ADA.sub,
      email: ADA.email,
      userinfo: { email: 'Ada@Example.org', email_verified: true },
    },
  ],
  [
    'only UserInfo has the email',
    { sub: ADA.sub, userinfo: { email: ADA.email, email_verified: true } },
  ],
  [
    'the ID token’s email is not text',
    {
      sub: ADA.sub,
      claims: { email: [ADA.email], email_verified: true },
      userinfo: { email: ADA.email, email_verified: true },
    },
  ],
])('an existing member signs in when %s', async (_label, identity) => {
  const o = await organization();
  expect(await signedInMember(o, await signInAs(o, identity))).toEqual(ADA_MEMBER);
});

test('a complete ID token makes no UserInfo request', async () => {
  const o = await organization();
  expect((await signInAs(o, ADA)).status).toBe(200);
  expect(o.provider.requests).toEqual([
    '/.well-known/openid-configuration',
    '/authorize',
    '/token',
    '/jwks',
  ]);
});

test.each<[string, Partial<ProviderOptions>, ProviderIdentity]>([
  ['UserInfo says nothing', {}, { sub: ADA.sub, email: ADA.email }],
  ['there is no UserInfo', NO_USERINFO, { sub: ADA.sub, email: ADA.email }],
  ['only UserInfo has the email', {}, { sub: ADA.sub, userinfo: { email: ADA.email } }],
])(
  'an email with no verification claim needs the operator’s trust when %s',
  async (_label, provider, identity) => {
    const cautious = await organization({ provider });
    expect(await refusal(await signInAs(cautious, identity))).toEqual(UNVERIFIED);
    const trusting = await organization({ provider, settings: TRUSTING });
    expect(await signedInMember(trusting, await signInAs(trusting, identity))).toEqual(ADA_MEMBER);
  },
);

test.each<[string, ProviderIdentity]>([
  ['the ID token says it is unverified', { ...ADA, email_verified: false }],
  [
    'UserInfo says it is unverified',
    { sub: ADA.sub, email: ADA.email, userinfo: { email: ADA.email, email_verified: false } },
  ],
  [
    'UserInfo says so without repeating the email',
    { sub: ADA.sub, email: ADA.email, userinfo: { email_verified: false } },
  ],
  ['the ID token’s claim is the string "true"', { ...ADA, email_verified: 'true' }],
  [
    'UserInfo’s claim is the string "true"',
    { sub: ADA.sub, email: ADA.email, userinfo: { email: ADA.email, email_verified: 'true' } },
  ],
  [
    'UserInfo has another email',
    {
      sub: ADA.sub,
      email: ADA.email,
      userinfo: { email: 'other@example.org', email_verified: true },
    },
  ],
  ['the email is not an address', { sub: ADA.sub, email: 'ada', email_verified: true }],
  ['there is no email anywhere', { sub: ADA.sub, email_verified: true }],
  ['UserInfo’s email is not text', { sub: ADA.sub, userinfo: { email: 7, email_verified: true } }],
])('an email is refused, even with the operator’s trust, when %s', async (_label, identity) => {
  const o = await organization({ settings: TRUSTING });
  expect(await refusal(await signInAs(o, identity))).toEqual(UNVERIFIED);
});

test('UserInfo about another subject is rejected', async () => {
  const o = await organization({ settings: TRUSTING });
  const userinfo = { sub: 'someone-else', email: ADA.email, email_verified: true };
  const response = await signInAs(o, { sub: ADA.sub, email: ADA.email, userinfo });
  expect(await refusal(response)).toEqual(REJECTED);
});

test.each<[string, Partial<ProviderOptions>]>([
  ['answers with a server error', { userinfoStatus: 500 }],
  ['refuses the access token', { userinfoStatus: 403 }],
  [
    'is on plain HTTP away from the loopback issuer',
    {
      metadata: (issuer) => ({
        userinfo_endpoint: `${issuer.replace('127.0.0.1', 'localhost')}/userinfo`,
      }),
    },
  ],
])('sign-in is unavailable when UserInfo %s', async (_label, provider) => {
  const o = await organization({ provider });
  const userinfo = { email: ADA.email, email_verified: true };
  const response = await signInAs(o, { sub: ADA.sub, userinfo });
  expect(await refusal(response)).toEqual(UNAVAILABLE);
});

test('sign-in is unavailable when the UserInfo connection drops', async () => {
  let drop = () => {};
  const o = await organization({ provider: { duringUserinfo: () => drop() } });
  drop = () => o.provider.stop();
  const response = await signInAs(o, { sub: ADA.sub, email: ADA.email });
  expect(await refusal(response)).toEqual(UNAVAILABLE);
});

test.each<[string, Partial<ProviderIdentity>, string]>([
  ['the ID token’s name', { claims: { name: ' Bo Åkesson ' } }, 'Bo Åkesson'],
  [
    'UserInfo’s name when the ID token is thin',
    {
      email_verified: undefined,
      userinfo: { name: 'Bo Li', email: BO.email, email_verified: true },
    },
    'Bo Li',
  ],
  ['the email’s local part without a name', {}, 'bo'],
  ['the email’s local part for a blank name', { claims: { name: '  ' } }, 'bo'],
  ['the email’s local part for a name that is not text', { claims: { name: 42 } }, 'bo'],
  ['100 characters of a longer name', { claims: { name: 'é'.repeat(150) } }, 'é'.repeat(100)],
  [
    'no half of an emoji where a long name is cut',
    { claims: { name: `${'n'.repeat(99)}😀` } },
    'n'.repeat(99),
  ],
])('a new colleague at an allowed domain joins with %s', async (_label, details, name) => {
  const o = await organization({ settings: OPEN_DOMAIN });
  const response = await signInAs(o, { ...BO, ...details });
  const joined = { ...BO_MEMBER, name };
  expect(await signedInMember(o, response)).toEqual(joined);
  expect(members(o)).toEqual([ADA_MEMBER, joined]);
});

test('a new member’s next sign-in finds them by subject', async () => {
  const o = await organization({ settings: OPEN_DOMAIN });
  await signInAs(o, BO);
  const again = await signInAs(o, { ...BO, email: 'bo@new.example', email_verified: false });
  expect(await signedInMember(o, again)).toEqual(BO_MEMBER);
  expect(members(o)).toEqual([ADA_MEMBER, BO_MEMBER]);
});

test.each<[string, ProviderIdentity, typeof STRANGER, { allowedDomains?: string[] }]>([
  ['a subdomain', { ...BO, email: 'bo@mail.example.org' }, STRANGER, OPEN_DOMAIN],
  ['a lookalike suffix', { ...BO, email: 'bo@evil-example.org' }, STRANGER, OPEN_DOMAIN],
  ['an unverified email', { ...BO, email_verified: false }, UNVERIFIED, OPEN_DOMAIN],
  ['no list set', BO, STRANGER, {}],
])('nobody joins with %s', async (_label, identity, expected, settings) => {
  const o = await organization({ settings });
  expect(await refusal(await signInAs(o, identity))).toEqual(expected);
  expect(members(o)).toEqual([ADA_MEMBER]);
});

test('an open invite grants its role and is used up', async () => {
  const o = await organization({ settings: OPEN_DOMAIN });
  const { code, link } = invite(o, BO.email, 'admin');
  const admin = { ...BO_MEMBER, role: 'admin' as Role };
  expect((await o.get(`/invite/${code}`)).status).toBe(200);
  expect(await signedInMember(o, await signInAs(o, BO))).toEqual(admin);
  expect(members(o)).toEqual([ADA_MEMBER, admin]);
  expect((await o.get(`/invite/${code}`)).status).toBe(410);
  expect(o.deps.db.prepare('SELECT usedAt FROM link WHERE id = ?').get(link.id)).toEqual({
    usedAt: o.deps.clock.now(),
  });
});

test.each<[string, (o: Organization) => void]>([
  [
    'expired',
    (o) => {
      invite(o, BO.email);
      o.tick(INVITE_MS);
    },
  ],
  [
    'used',
    (o) => {
      const { code } = invite(o, BO.email);
      consumeLink(o.deps.db, 'invite', code, o.deps.clock.now());
    },
  ],
  ['revoked', (o) => revokeInvite(o.deps.db, invite(o, BO.email).link.id)],
  ['someone else’s', (o) => invite(o, 'dana@example.org')],
])('an invite that is %s lets nobody in', async (_label, prepare) => {
  const o = await organization();
  prepare(o);
  expect(await refusal(await signInAs(o, BO))).toEqual(STRANGER);
  expect(members(o)).toEqual([ADA_MEMBER]);
});

test('the newest of several invites decides the role and the others stay open', async () => {
  const o = await organization();
  const older = invite(o, BO.email, 'admin');
  o.tick(1000);
  const newer = invite(o, BO.email, 'member');
  expect(await signedInMember(o, await signInAs(o, BO))).toEqual(BO_MEMBER);
  expect([
    (await o.get(`/invite/${older.code}`)).status,
    (await o.get(`/invite/${newer.code}`)).status,
  ]).toEqual([200, 410]);
});

test('a sign-in that fails to link leaves no member and the invite open', async () => {
  const o = await organization();
  const { code } = invite(o, BO.email);
  o.deps.db.run(
    `CREATE TRIGGER refuse_link BEFORE INSERT ON oidc_identity BEGIN SELECT RAISE(ABORT, 'full'); END`,
  );
  expect((await signInAs(o, BO)).status).toBe(500);
  expect(members(o)).toEqual([ADA_MEMBER]);
  expect((await o.get(`/invite/${code}`)).status).toBe(200);
  o.deps.db.run('DROP TRIGGER refuse_link');
  expect(await signedInMember(o, await signInAs(o, BO))).toEqual(BO_MEMBER);
});

test.each<[string, ProviderIdentity]>([
  ['the same sign-in', BO],
  ['a new email on the same subject', { ...BO, email: 'robert@example.org' }],
  ['a new subject with the same email', { ...BO, sub: 'bo-again' }],
])('a removed member stays out of an allowed domain with %s', async (_label, identity) => {
  const o = await removedBo();
  expect(await refusal(await signInAs(o, identity))).toEqual(STRANGER);
  expect(members(o)).toEqual([ADA_MEMBER]);
});

test('a member who never used organization sign-in stays out once removed', async () => {
  const o = await organization({ settings: OPEN_DOMAIN });
  const { code } = invite(o, BO.email);
  await o.post(`/invite/${code}`, { name: 'bo', password: PASSWORD });
  expect(members(o)).toEqual([ADA_MEMBER, BO_MEMBER]);
  remove(o, BO.email);
  expect(await refusal(await signInAs(o, BO))).toEqual(STRANGER);
});

test.each<[string, (o: Organization, code: string) => unknown]>([
  ['organization sign-in', (o) => signInAs(o, BO)],
  [
    'the invite’s password form',
    (o, code) => o.post(`/invite/${code}`, { name: 'bo', password: PASSWORD }),
  ],
])('a new invite brings a removed member back through %s', async (_label, accept) => {
  const o = await removedBo();
  await accept(o, invite(o, BO.email).code);
  expect(members(o)).toEqual([ADA_MEMBER, BO_MEMBER]);
  expect(await signedInMember(o, await signInAs(o, BO))).toEqual(BO_MEMBER);
  remove(o, BO.email);
  expect(await refusal(await signInAs(o, BO))).toEqual(STRANGER);
});

test('an invite left open from before a removal does not undo it', async () => {
  const o = await organization();
  const older = invite(o, BO.email, 'admin');
  o.tick(1000);
  invite(o, BO.email);
  const other = invite(o, 'dana@example.org');
  expect(await signedInMember(o, await signInAs(o, BO))).toEqual(BO_MEMBER);
  remove(o, BO.email);
  expect(await refusal(await signInAs(o, BO))).toEqual(STRANGER);
  expect([
    (await o.get(`/invite/${older.code}`)).status,
    (await o.get(`/invite/${other.code}`)).status,
  ]).toEqual([410, 200]);
});

test('two callbacks at once for one new person leave one member with two sessions', async () => {
  const o = await organization({ settings: OPEN_DOMAIN });
  const callbacks: [url: string, cookie: string][] = [];
  for (const { location, cookie } of [await begin(o), await begin(o)])
    callbacks.push([await o.provider.authorize(location, BO), cookie]);
  const responses = await Promise.all(callbacks.map(([url, cookie]) => callback(o, url, cookie)));
  const sessions = await Promise.all(responses.map((response) => sessionFrom(o, response)));
  const [first, second] = sessions.map(({ signedIn }) => signedIn);
  expect(first?.member).toEqual({ id: expect.any(String), ...BO_MEMBER });
  expect(second?.member).toEqual(first?.member);
  expect(second?.sessionId).not.toBe(first?.sessionId);
  expect(members(o)).toEqual([ADA_MEMBER, BO_MEMBER]);
});

test('a reset link gives a member who joined without a password their first one', async () => {
  const o = await organization({ settings: OPEN_DOMAIN });
  const { signedIn } = await sessionFrom(o, await signInAs(o, BO));
  const attempt = () => o.post('/sign-in', { email: BO.email, password: PASSWORD });
  expect((await attempt()).status).toBe(401);
  o.tick(60_000);
  const { code } = createReset(
    o.deps.db,
    { userId: signedIn?.member.id ?? '', createdBy: o.admin?.id ?? '' },
    o.deps.clock,
  );
  expect(await signedInMember(o, await o.post(`/reset/${code}`, { password: PASSWORD }))).toEqual(
    BO_MEMBER,
  );
  expect(await signedInMember(o, await attempt())).toEqual(BO_MEMBER);
});
