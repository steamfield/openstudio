/**
 * Organization sign-in end to end: the sign-in page, a real loopback OpenID Connect provider,
 * the code exchange and ID token checks, the member match, and a real session that the session
 * service resolves and sign-out ends.
 */
import { expect, onTestFinished, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { setSignInEnabled } from '../../src/accounts/oidc/settings';
import { removeMember } from '../../src/accounts/users';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { accountsDeps, addMember, setUp } from '../helpers/accounts';
import { HELD, runPageScripts, tabStorage } from './fixtures';
import {
  ADA,
  begin,
  CLIENT,
  callback,
  EXPIRED,
  OFF,
  organization,
  PASSWORD_INSTEAD,
  REJECTED,
  refusal,
  STRANGER,
  sessionFrom,
  signInAs,
  UNAVAILABLE,
  UNVERIFIED,
} from './oidc.test-support';
import { type ProviderIdentity, startProvider } from './oidc-provider';

test('the sign-in page offers the organization next to passwords and carries a chart hash', async () => {
  const o = await organization();
  const body = await (await o.get('/sign-in')).text();
  expect(body).toContain(
    '</div></form><hr><form method="post" action="/sign-in/oidc"><input id="organization-next" name="next" type="hidden" value=""><div class="actions"><button type="submit">Sign in with your organization</button></div></form><p class="help footer">',
  );
  expect(runPageScripts(body, '#/charts/abc').next).toEqual({
    next: '#/charts/abc',
    'organization-next': '#/charts/abc',
  });
});

test.each([
  {
    secure: false,
    attempt: /^openstudio_oidc=[\w-]{43}; Max-Age=600; Path=\/; HttpOnly; SameSite=Lax$/,
  },
  {
    secure: true,
    attempt:
      /^__Host-openstudio_oidc=[\w-]{43}; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
  },
])(
  'a verified member signs in, lands on their chart and signs out (secure: $secure)',
  async ({ secure, attempt }) => {
    const o = await organization({ secure });
    const start = await o.post('/sign-in/oidc', { next: '#/charts/abc' });
    const location = new URL(start.headers.get('location') ?? '');
    expect({
      status: start.status,
      endpoint: `${location.origin}${location.pathname}`,
      query: Object.fromEntries(location.searchParams),
      cookies: start.headers.getSetCookie(),
    }).toEqual({
      status: 303,
      endpoint: `${o.provider.issuer}/authorize`,
      query: {
        client_id: 'studio',
        redirect_uri: `${o.deps.site.origin}/sign-in/oidc/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        state: expect.stringMatching(/^[\w-]{43}$/),
        nonce: expect.stringMatching(/^[\w-]{43}$/),
        code_challenge: expect.stringMatching(/^[\w-]{43}$/),
        code_challenge_method: 'S256',
      },
      cookies: [expect.stringMatching(attempt)],
    });
    const cookie = start.headers.getSetCookie()[0]?.split(';')[0] ?? '';
    const landed = await callback(o, await o.provider.authorize(location.href, ADA), cookie);
    const body = await landed.text();
    const prefix = secure ? '__Host-' : '';
    expect({
      status: landed.status,
      main: body.match(/<main>([\s\S]*)<\/main>/)?.[1],
      cookies: landed.headers
        .getSetCookie()
        .map((line) => line.replace(/^([^=;]+)=[^;]+;/, '$1=…;')),
    }).toEqual({
      status: 200,
      main: `<h1>Signing you in</h1><p class="lede">You're signed in. <a id="continue" href="/#/charts/abc">Continue to OpenStudio</a></p><script>location.replace(document.getElementById('continue').href);</script>`,
      cookies: [
        `${prefix}openstudio_oidc=; Max-Age=0; Path=/; HttpOnly${secure ? '; Secure' : ''}; SameSite=Lax`,
        `${prefix}openstudio_session=…; Max-Age=2592000; Path=/; HttpOnly${secure ? '; Secure' : ''}; SameSite=Strict`,
        `${prefix}openstudio_session_data=…; Max-Age=300; Path=/; HttpOnly${secure ? '; Secure' : ''}; SameSite=Strict`,
      ],
    });
    const session = await sessionFrom(o, landed);
    expect(session.signedIn?.member).toEqual({
      id: o.admin?.id ?? '',
      name: 'Ada',
      email: 'ada@example.org',
      role: 'admin',
    });
    const signOut = await o.post('/sign-out', {}, { cookie: session.cookie });
    expect(signOut.status).toBe(303);
    const ended = await o.deps.sessions.resolve(
      new Headers({ cookie: session.cookie.split('; ')[0] ?? '' }),
    );
    expect(ended).toBeNull();
  },
);

test('a chart link stays out of the organization sign-in and its refusals', async () => {
  const o = await organization();
  const link = `#/open?openchart=10&spec=${'x'.repeat(500_000)}`;
  const tab = tabStorage();
  const page = await (await o.get('/sign-in')).text();
  const arrival = runPageScripts(page, link, tab);
  expect({ next: arrival.next, held: arrival.held }).toEqual({
    next: { next: '', 'organization-next': '' },
    held: { [HELD]: link },
  });
  const start = await o.post('/sign-in/oidc', { next: arrival.next['organization-next'] ?? '' });
  const location = start.headers.get('location') ?? '';
  const cookie = start.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  expect(location.length).toBeLessThan(1_000);
  const refused = await callback(
    o,
    await o.provider.authorize(location, { ...ADA, email_verified: false }),
    cookie,
  );
  expect(runPageScripts(await refused.text(), '', tab)).toMatchObject({
    next: { next: '', 'organization-next': '' },
    held: { [HELD]: link },
    opened: [],
  });
  expect(await (await signInAs(o, ADA)).text()).toContain('<a id="continue" href="/">');
});

test('an organization refusal keeps a link the browser would not hold at the empty link', async () => {
  const o = await organization();
  const page = await (await o.get('/sign-in')).text();
  const { next } = runPageScripts(page, '#/open?spec=abc', tabStorage('write'));
  expect(next).toEqual({ next: '#/open', 'organization-next': '#/open' });
  const refused = await signInAs(o, { ...ADA, email_verified: false }, next['organization-next']);
  expect(runPageScripts(await refused.text(), '').next).toEqual(next);
  const landed = await signInAs(o, ADA, next['organization-next']);
  expect(await landed.text()).toContain('<a id="continue" href="/#/open">');
});

test('an unsafe chart hash lands on the library instead', async () => {
  const o = await organization();
  const body = await (await signInAs(o, ADA, '#/charts/abc#//elsewhere.example')).text();
  expect(body).toContain('<a id="continue" href="/">');
});

test('a linked member keeps signing in after their email changes at the provider', async () => {
  const o = await organization();
  expect((await signInAs(o, ADA)).status).toBe(200);
  const changed = await signInAs(o, {
    sub: ADA.sub,
    email: 'ada@new.example',
    email_verified: false,
  });
  expect(changed.status).toBe(200);
  expect((await sessionFrom(o, changed)).signedIn?.member.id).toBe(o.admin?.id ?? '');
});

test('a verified email that matches no member is refused without creating anyone', async () => {
  const o = await organization();
  const stranger = { sub: 'eve', email: 'eve@example.org', email_verified: true };
  const response = await signInAs(o, stranger);
  expect(await refusal(response)).toEqual(STRANGER);
  expect(o.deps.db.prepare('SELECT email FROM "user"').all()).toEqual([
    { email: 'ada@example.org' },
  ]);
});

test('a second subject with a linked member’s email is refused', async () => {
  const o = await organization();
  expect((await signInAs(o, ADA)).status).toBe(200);
  const response = await signInAs(o, { ...ADA, sub: 'someone-else' });
  expect(await refusal(response)).toEqual({
    ...STRANGER,
    title: 'Your account is linked to a different organization sign-in',
    message: 'Sign in with that one, or ask an admin for help.',
  });
});

test.each([
  ['absent', undefined],
  ['false', false],
  ['the string "true"', 'true'],
])('an email whose verification is %s never links a member', async (_label, verified) => {
  const o = await organization();
  const response = await signInAs(o, { sub: ADA.sub, email: ADA.email, email_verified: verified });
  expect(await refusal(response)).toEqual(UNVERIFIED);
  // Nothing was linked, so a verified sign-in for the same subject still links normally.
  expect((await signInAs(o, ADA)).status).toBe(200);
});

test.each<[string, ProviderIdentity]>([
  ['a tampered signature', { ...ADA, tamper: true }],
  ['the wrong nonce', { ...ADA, claims: { nonce: 'another-nonce' } }],
  ['another audience', { ...ADA, claims: { aud: 'another-client' } }],
  ['another issuer', { ...ADA, claims: { iss: 'http://127.0.0.1:1' } }],
  ['an expired token', { ...ADA, claims: { exp: Math.floor(Date.now() / 1000) - 600 } }],
])('an ID token with %s is rejected', async (_label, identity) => {
  const o = await organization();
  const response = await signInAs(o, identity);
  expect(await refusal(response)).toEqual(REJECTED);
});

test('the provider’s error text is never shown', async () => {
  const o = await organization();
  const { location, cookie } = await begin(o);
  const state = new URL(location).searchParams.get('state') ?? '';
  const url = `${o.deps.site.origin}/sign-in/oidc/callback?error=access_denied&error_description=%3Cb%3Ehello%3C%2Fb%3E&state=${state}`;
  const response = await callback(o, url, cookie);
  expect(await refusal(response.clone())).toEqual(REJECTED);
  expect(await response.text()).not.toMatch(/hello|access_denied/);
});

test('a replayed callback is refused even with its cookie', async () => {
  const o = await organization();
  const { location, cookie } = await begin(o);
  const url = await o.provider.authorize(location, ADA);
  expect((await callback(o, url, cookie)).status).toBe(200);
  expect(await refusal(await callback(o, url, cookie))).toEqual(EXPIRED);
});

test('a callback without the attempt cookie is refused and uses the attempt up', async () => {
  const o = await organization();
  const { location, cookie } = await begin(o);
  const url = await o.provider.authorize(location, ADA);
  expect(await refusal(await callback(o, url))).toEqual(EXPIRED);
  expect(await refusal(await callback(o, url, cookie))).toEqual(EXPIRED);
});

test('a callback carrying another attempt’s cookie is refused', async () => {
  const o = await organization();
  const victim = await begin(o);
  const attacker = await begin(o);
  const url = await o.provider.authorize(victim.location, ADA);
  expect(await refusal(await callback(o, url, attacker.cookie))).toEqual(EXPIRED);
});

test('an attempt expires after ten minutes', async () => {
  const o = await organization();
  const { location, cookie } = await begin(o);
  const url = await o.provider.authorize(location, ADA);
  o.tick(10 * 60 * 1000);
  expect(await refusal(await callback(o, url, cookie))).toEqual(EXPIRED);
});

test('turning sign-in off before the callback refuses it', async () => {
  const o = await organization();
  const { location, cookie } = await begin(o);
  const url = await o.provider.authorize(location, ADA);
  setSignInEnabled(o.deps, false);
  expect(await refusal(await callback(o, url, cookie))).toEqual(OFF);
});

test('turning sign-in off while the code is being exchanged refuses the session', async () => {
  let disable = () => {};
  const o = await organization({ provider: { duringToken: () => disable() } });
  disable = () => setSignInEnabled(o.deps, false);
  expect(await refusal(await signInAs(o, ADA))).toEqual(OFF);
  expect(o.deps.db.prepare('SELECT count(*) AS n FROM oidc_identity').get()).toEqual({ n: 0 });
});

test('a removed member loses the session and the link', async () => {
  const o = await organization();
  const bo = await addMember(o.deps, { name: 'Bo', email: 'bo@example.org' });
  const identity = { sub: 'bo-subject', email: 'bo@example.org', email_verified: true };
  const landed = await signInAs(o, identity);
  const { cookie, signedIn } = await sessionFrom(o, landed);
  expect(signedIn?.member.id).toBe(bo.id);
  removeMember(o.deps.db, bo.id, o.deps.sessions.accessChanged);
  expect(await o.deps.sessions.resolve(new Headers({ cookie }))).toBeNull();
  expect(await refusal(await signInAs(o, identity))).toEqual(STRANGER);
});

test('a provider that fails discovery leaves the password form', async () => {
  const o = await organization({ provider: { discoveryStatus: 500 } });
  expect(await refusal(await o.post('/sign-in/oidc'))).toEqual({
    ...EXPIRED,
    status: 503,
    title: 'Your organization&#39;s sign-in isn&#39;t responding',
    message: `Try again in a few minutes. ${PASSWORD_INSTEAD}`,
    cookies: [],
  });
});

test('a provider that never answers discovery leaves the password form', async () => {
  const held = Promise.withResolvers<void>();
  const o = await organization({ provider: { delayDiscovery: held.promise } });
  try {
    expect(await refusal(await o.post('/sign-in/oidc'))).toEqual({
      ...EXPIRED,
      status: 503,
      title: 'Your organization&#39;s sign-in isn&#39;t responding',
      message: `Try again in a few minutes. ${PASSWORD_INSTEAD}`,
      cookies: [],
    });
  } finally {
    held.resolve();
  }
  expect((await o.post('/sign-in/oidc')).status).toBe(303);
}, 10000);

test('plain HTTP to any origin but the loopback issuer is never contacted', async () => {
  const o = await organization({
    provider: {
      metadata: (issuer) => ({
        token_endpoint: `${issuer.replace('127.0.0.1', 'localhost')}/token`,
      }),
    },
  });
  const { location, cookie } = await begin(o);
  const response = await callback(o, await o.provider.authorize(location, ADA), cookie);
  expect(await refusal(response)).toEqual({
    ...EXPIRED,
    status: 503,
    title: 'Your organization&#39;s sign-in isn&#39;t responding',
    message: `Try again in a few minutes. ${PASSWORD_INSTEAD}`,
  });
});

test('the whole accounts app lets a signed-out browser through both pages only after setup', async () => {
  const deps = accountsDeps({ secure: false });
  const provider = startProvider(CLIENT);
  onTestFinished(() => provider.stop());
  deps.oidc = { issuer: provider.issuer, ...CLIENT };
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder: '/private/folder',
    folderLabel: 'ignored',
    version: 'test-version',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const start = () =>
    app.request(`${deps.site.origin}/sign-in/oidc`, {
      method: 'POST',
      headers: { host: deps.site.host, origin: deps.site.origin },
      body: new URLSearchParams(),
    });
  const host = { host: deps.site.host };
  const before = await app.request(`${deps.site.origin}/sign-in/oidc/callback?state=x`, {
    headers: host,
  });
  expect([before.status, before.headers.get('location')]).toEqual([303, '/setup']);
  await setUp(deps);
  setSignInEnabled(deps, true);
  const started = await start();
  const location = started.headers.get('location') ?? '';
  expect([started.status, location.startsWith(`${provider.issuer}/authorize?`)]).toEqual([
    303,
    true,
  ]);
  const cookie = started.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  const url = await provider.authorize(location, ADA);
  const landed = await app.request(url, { headers: { ...host, cookie } });
  expect(landed.status).toBe(200);
  expect(await landed.text()).toContain('<a id="continue" href="/">');
  deps.db.close();
});

test('organization sign-in skips a vanished member but surfaces session storage failure', async () => {
  const o = await organization();
  expect(await o.deps.sessions.startSession('no-such-id')).toBeNull();
  const member = await addMember(o.deps, { name: 'Bo', email: 'bo@example.org' });
  o.deps.db.prepare('DROP TABLE session').run();
  await expect(o.deps.sessions.startSession(member.id)).rejects.toThrow();
});

test('disabling during discovery stops the redirect without an attempt cookie', async () => {
  let disable = () => {};
  const o = await organization({
    provider: {
      metadata: () => {
        disable();
        return {};
      },
    },
  });
  disable = () => setSignInEnabled(o.deps, false);
  expect(await refusal(await o.post('/sign-in/oidc'))).toEqual({ ...OFF, cookies: [] });
});

test('the password fallback keeps the safe chart after discovery and callback refusals', async () => {
  const down = await organization({ provider: { discoveryStatus: 500 } });
  const o = await organization();
  for (const response of [
    await down.post('/sign-in/oidc', { next: '#/charts/abc' }),
    await signInAs(o, { ...ADA, email_verified: false }, '#/charts/abc'),
  ])
    expect(await response.text()).toContain(
      '<input id="next" name="next" type="hidden" value="#/charts/abc">',
    );
});

test('a silent discovery endpoint times out and releases the browser to the password form', async () => {
  const discovery = Promise.withResolvers<void>();
  const o = await organization({ provider: { delayDiscovery: discovery.promise } });
  try {
    expect(await refusal(await o.post('/sign-in/oidc'))).toEqual({
      ...EXPIRED,
      status: 503,
      title: 'Your organization&#39;s sign-in isn&#39;t responding',
      message: `Try again in a few minutes. ${PASSWORD_INSTEAD}`,
      cookies: [],
    });
  } finally {
    discovery.resolve();
  }
}, 10000);

test('a server without passwords never suggests one when it refuses', async () => {
  const down = await organization({
    settings: { only: true },
    provider: { discoveryStatus: 500 },
  });
  const o = await organization({ settings: { only: true } });
  expect([
    await refusal(await down.post('/sign-in/oidc')),
    await refusal(await signInAs(o, { ...ADA, tamper: true })),
  ]).toEqual([
    { ...UNAVAILABLE, cookies: [], message: 'Try again in a few minutes.', passwordForm: false },
    { ...REJECTED, message: 'Start again from this page.', passwordForm: false },
  ]);
});
