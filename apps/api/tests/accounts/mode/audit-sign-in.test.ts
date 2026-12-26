/** The audit trail's entries for setup, sign-in and sign-out, by password and through the organization. */
import { expect, test } from 'bun:test';
import { PASSWORD } from '../../helpers/accounts';
import type { ProviderIdentity } from '../../pages/oidc-provider';
import {
  bo,
  entry,
  identityProvider,
  memberNamed,
  organizationSignIn,
  server,
  setupForm,
  staffed,
} from './audit.test-support';

test('setting up records the setup and the sign-in it ends with', async () => {
  const s = await server({ setup: false });
  expect((await s.post('/setup', { ...setupForm, code: 'wrong' })).status).toBe(400);
  expect(s.recorded()).toEqual([]);
  expect((await s.post('/setup', setupForm)).status).toBe(303);
  const ada = memberNamed(s, 'ada@example.org');
  expect(s.recorded()).toEqual([
    entry('setup', ada),
    entry('sign_in', ada, { detail: { method: 'password' } }),
  ]);
});

test('signing in and out each record the member', async () => {
  const s = await server();
  const ada = memberNamed(s, 'ada@example.org');
  const signedIn = await s.post('/sign-in', { email: ' Ada@Example.org ', password: PASSWORD });
  expect(signedIn.status).toBe(303);
  expect(s.recorded()).toEqual([entry('sign_in', ada, { detail: { method: 'password' } })]);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  expect((await s.post('/sign-out', {}, cookie)).status).toBe(303);
  expect(s.recorded()).toEqual([entry('sign_out', ada)]);
  // Nobody is signed in by now, so there is nothing to sign out of.
  expect((await s.post('/sign-out', {}, cookie)).headers.get('location')).toBe('/sign-in');
  expect(s.recorded()).toEqual([]);
});

test('without a trusted proxy the address is the connection, not a forwarded header', async () => {
  const s = await server();
  s.deps.site.trustProxy = false;
  await s.post('/sign-in', { email: 'ada@example.org', password: PASSWORD });
  expect(s.recorded().map(({ address }) => address)).toEqual(['10.0.0.1']);
});

test('a wrong password records the typed email only when it is one', async () => {
  const s = await server();
  const failed = (email?: string) =>
    entry('sign_in_failed', null, {
      detail: { method: 'password', reason: 'wrong_credentials', ...(email ? { email } : {}) },
    });
  for (const email of ['Ada@example.org', 'nobody@example.org', PASSWORD, ''])
    expect((await s.post('/sign-in', { email, password: 'not the password' })).status).toBe(401);
  expect(s.recorded()).toEqual([
    failed('ada@example.org'),
    failed('nobody@example.org'),
    failed(),
    failed(),
  ]);
});

test('a sign-in the account must wait for is recorded as rate limited', async () => {
  const s = await server();
  const attempt = () => s.post('/sign-in', { email: 'ada@example.org', password: 'wrong' });
  for (let count = 0; count < 4; count++) await attempt();
  s.recorded();
  expect((await attempt()).status).toBe(429);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: { method: 'password', reason: 'rate_limited', email: 'ada@example.org' },
    }),
  ]);
});

test("one network's sign-ins stop adding lines once its form budget is spent", async () => {
  const s = await server();
  for (let count = 0; count < 30; count++) await s.post('/sign-in/oidc');
  expect(s.recorded()).toHaveLength(30);
  const statuses = [
    await s.post('/sign-in', { email: 'ada@example.org', password: PASSWORD }),
    await s.post('/sign-in/oidc'),
  ].map((response) => response.status);
  expect(statuses).toEqual([429, 429]);
  expect(s.recorded()).toEqual([]);
});

test('a password sign-in is recorded as refused while passwords are off', async () => {
  const s = await server({ oidc: identityProvider().oidc });
  const refused = await s.post('/sign-in', { email: 'ada@example.org', password: PASSWORD });
  expect(refused.status).toBe(403);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: { method: 'password', reason: 'passwords_off', email: 'ada@example.org' },
    }),
  ]);
});

test('an organization sign-in records an existing member without a join', async () => {
  const { provider, oidc } = identityProvider();
  const s = await server({ oidc });
  const ada = memberNamed(s, 'ada@example.org');
  const identity = { sub: 'ada-subject', email: ada.email, email_verified: true };
  expect((await organizationSignIn(s, provider, identity)).status).toBe(200);
  expect(s.recorded()).toEqual([entry('sign_in', ada, { detail: { method: 'organization' } })]);
});

test.each(['invite', 'domain'] as const)(
  'an organization sign-in that creates a member by %s records the join, then the sign-in',
  async (how) => {
    const { provider, oidc } = identityProvider(
      how === 'domain' ? { allowedDomains: ['example.org'] } : {},
    );
    const s = await staffed({ oidc });
    if (how === 'invite')
      await s.api(s.ada, 'POST', '/admin/invites', { email: bo.email, role: 'member' });
    s.recorded();
    expect((await organizationSignIn(s, provider, bo)).status).toBe(200);
    const joined = memberNamed(s, bo.email);
    expect(s.recorded()).toEqual([
      entry('member_joined', joined, { detail: { how } }),
      entry('sign_in', joined, { detail: { method: 'organization' } }),
    ]);
  },
);

test.each<[string, ProviderIdentity, number]>([
  ['no_account', bo, 403],
  ['email_unverified', { ...bo, email_verified: false }, 403],
])(
  'an organization sign-in refused as %s records only that reason',
  async (reason, who, status) => {
    const { provider, oidc } = identityProvider();
    const s = await server({ oidc });
    expect((await organizationSignIn(s, provider, who)).status).toBe(status);
    expect(s.recorded()).toEqual([
      entry('sign_in_failed', null, { detail: { method: 'organization', reason } }),
    ]);
  },
);

test('a second provider account for one member is recorded as linked elsewhere', async () => {
  const { provider, oidc } = identityProvider();
  const s = await server({ oidc });
  const ada = { sub: 'ada-subject', email: 'ada@example.org', email_verified: true };
  await organizationSignIn(s, provider, ada);
  s.recorded();
  const second = await organizationSignIn(s, provider, { ...ada, sub: 'another-subject' });
  expect(second.status).toBe(403);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: { method: 'organization', reason: 'linked_elsewhere' },
    }),
  ]);
});

test('an organization sign-in the server has turned off is recorded as off', async () => {
  const s = await server();
  expect((await s.post('/sign-in/oidc')).status).toBe(403);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: { method: 'organization', reason: 'organization_off' },
    }),
  ]);
});

test.each<[string, string, { tamper?: boolean; secret?: string }]>([
  ['a token with a bad signature', 'OAUTH_INVALID_RESPONSE', { tamper: true }],
  ['a client secret the provider refuses', 'invalid_grant', { secret: 'expired' }],
])('%s is recorded as rejected, with its code', async (_, code, { tamper, secret }) => {
  const { provider, oidc } = identityProvider(secret ? { clientSecret: secret } : {});
  const s = await server({ oidc });
  expect((await organizationSignIn(s, provider, { ...bo, tamper })).status).toBe(401);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: { method: 'organization', reason: 'provider_rejected', code },
    }),
  ]);
});

test('a provider that is unreachable is recorded as unavailable', async () => {
  const s = await server({ oidc: identityProvider({}, 500).oidc });
  expect((await s.post('/sign-in/oidc')).status).toBe(503);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: {
        method: 'organization',
        reason: 'provider_unavailable',
        code: 'OAUTH_RESPONSE_IS_NOT_CONFORM',
      },
    }),
  ]);
});

test("a provider's refusal is recorded by its code and not its text, and a callback with no attempt adds nothing", async () => {
  const s = await server({ oidc: identityProvider().oidc });
  const started = await s.post('/sign-in/oidc');
  const cookie = started.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  const state = new URL(started.headers.get('location') ?? '').searchParams.get('state');
  const answer = `error=access_denied&error_description=text-from-the-provider&state=${state}`;
  const callback = () => s.send(`/sign-in/oidc/callback?${answer}`, { headers: { cookie } });
  expect([(await callback()).status, (await callback()).status]).toEqual([401, 400]);
  expect(s.recorded()).toEqual([
    entry('sign_in_failed', null, {
      detail: { method: 'organization', reason: 'provider_rejected', code: 'access_denied' },
    }),
  ]);
});
