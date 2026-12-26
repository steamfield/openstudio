/**
 * Organization sign-in as the only way in: every password page and route is refused on the server
 * without changing anything, and invites and the sign-in page lead to the organization instead.
 */
import { afterEach, expect, test } from 'bun:test';
import { createInvite, createReset } from '../../src/accounts/links';
import { PASSWORDS_OFF } from '../../src/accounts/oidc/settings';
import { accountPages } from '../../src/pages';
import {
  cookieHeaders,
  ORGANIZATION_ONLY,
  startAccounts,
} from '../accounts/identity/start.test-support';
import { addMember, PASSWORD, SETUP_CODE } from '../helpers/accounts';
import { tempFolder } from '../helpers/temp-folder';
import { type Fixture, fixture, refusal, success } from '../routes/accounts/fixture';
import { HELD, pages, runPageScripts } from './fixtures';
import { startProvider } from './oidc-provider';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const NEW_PASSWORD = 'a new long password';
type Pages = Awaited<ReturnType<typeof pages>>;

/** The page router of a set-up server with passwords off. */
async function passwordsOff() {
  const f = await pages({ secure: false });
  f.deps.oidc = ORGANIZATION_ONLY;
  return f;
}

/** The account routes of a set-up server with passwords off. */
async function routesWithPasswordsOff() {
  const f = await fixture();
  cleanups.push(() => f.deps.db.close());
  f.deps.oidc = ORGANIZATION_ONLY;
  return f;
}

/** Everything a password request could change. */
function stored({ deps }: Pick<Pages | Fixture, 'deps'>) {
  return ['user', 'account', 'session', 'link', 'agent_token', 'setting'].map((table) =>
    deps.db.prepare(`SELECT * FROM "${table}"`).all(),
  );
}

/** What a page says and which forms and fields it offers. */
async function shown(response: Response) {
  const body = await response.text();
  return {
    status: response.status,
    cookies: response.headers.getSetCookie(),
    heading: body.match(/<h1>([^<]*)<\/h1>/)?.[1],
    alert: body.match(/<p class="notice-title"><svg[\s\S]*?<\/svg>([^<]*)<\/p>/)?.[1],
    forms: [...body.matchAll(/<form method="post" action="([^"]*)">/g)].map((match) => match[1]),
    fields: [...body.matchAll(/<input id="([^"]*)"/g)].map((match) => match[1]),
    mentionsPassword: /password/i.test(body.replace(PASSWORDS_OFF, '')),
  };
}
const SIGN_IN = {
  status: 200,
  cookies: [],
  heading: 'Sign in to Metro Desk',
  alert: undefined,
  forms: ['/sign-in/oidc'],
  fields: ['organization-next'],
  mentionsPassword: false,
};
const REFUSED = { ...SIGN_IN, status: 403, alert: PASSWORDS_OFF };
const INVITED = { ...SIGN_IN, heading: 'Join Metro Desk' };

test('the sign-in page offers only the organization and still carries a chart hash or link', async () => {
  const f = await passwordsOff();
  expect(await shown(await f.get('/sign-in'))).toEqual(SIGN_IN);
  const body = await (await f.get('/sign-in')).text();
  expect(runPageScripts(body, '#/charts/abc').next).toEqual({
    'organization-next': '#/charts/abc',
  });
  expect(runPageScripts(body, '#/open?c=1').held).toEqual({ [HELD]: '#/open?c=1' });
});

test('a posted password is refused with the right credentials, and keeps the chart to open', async () => {
  const f = await passwordsOff();
  const before = stored(f);
  const values = { email: 'ada@example.org', password: PASSWORD, next: '#/charts/abc' };
  const response = await f.post('/sign-in', values);
  expect(await response.clone().text()).toContain('name="next" type="hidden" value="#/charts/abc"');
  expect(await shown(response)).toEqual(REFUSED);
  expect(stored(f)).toEqual(before);
  f.deps.oidc = undefined;
  expect((await f.post('/sign-in', values)).status).toBe(303);
});

test('setup never shows its form and refuses its post, even while the server has no admin', async () => {
  const f = await pages({ setup: false, secure: false });
  f.deps.oidc = ORGANIZATION_ONLY;
  const before = stored(f);
  const refused = { ...REFUSED, heading: 'Sign in to OpenStudio' };
  expect(await shown(await f.get('/setup'))).toEqual(refused);
  const response = await f.post('/setup', {
    code: SETUP_CODE,
    name: 'Ada',
    email: 'ada@example.org',
    password: PASSWORD,
    workspace: 'Metro Desk',
  });
  expect(await shown(response)).toEqual(refused);
  expect(stored(f)).toEqual(before);
});

/** A live link of each kind: Ada's reset and Bo's invite. */
function links({ deps, admin }: Pages) {
  const createdBy = admin?.id ?? '';
  const invite = { email: 'bo@example.org', role: 'member' as const, createdBy };
  return {
    reset: `/reset/${createReset(deps.db, { userId: createdBy, createdBy }, deps.clock).code}`,
    invite: `/invite/${createInvite(deps.db, invite, deps.clock).code}`,
  };
}

test('a reset link made earlier is refused and works again once passwords are back', async () => {
  const f = await passwordsOff();
  const { reset } = links(f);
  const before = stored(f);
  expect(await shown(await f.get(reset))).toEqual(REFUSED);
  expect(await shown(await f.post(reset, { password: NEW_PASSWORD }))).toEqual(REFUSED);
  expect(stored(f)).toEqual(before);
  f.deps.oidc = undefined;
  expect((await f.post(reset, { password: NEW_PASSWORD })).status).toBe(303);
});

test('an invite leads to the organization and its password form is refused', async () => {
  const f = await passwordsOff();
  const { invite } = links(f);
  const before = stored(f);
  const page = await f.get(invite);
  const body = await page.clone().text();
  expect(body).toContain('Ada invited <span class="identity">bo@example.org</span>');
  expect(body).toContain('<p>Sign in as bo@example.org and your account is created.</p>');
  expect(await shown(page)).toEqual(INVITED);
  expect(await shown(await f.post(invite, { name: 'Bo', password: NEW_PASSWORD }))).toEqual({
    ...INVITED,
    status: 403,
    alert: PASSWORDS_OFF,
  });
  expect(stored(f)).toEqual(before);
});

test('an unusable invite says so rather than offering the organization', async () => {
  const f = await passwordsOff();
  const unknown = `/invite/${'a'.repeat(22)}`;
  for (const response of [await f.get(unknown), await f.post(unknown, { password: PASSWORD })])
    expect(await shown(response)).toEqual({
      ...SIGN_IN,
      status: 410,
      heading: 'This invite link can&#39;t be used',
      forms: [],
      fields: [],
    });
});

test('a network over its form budget sees no password form on any page', async () => {
  const f = await passwordsOff();
  const { reset, invite } = links(f);
  let status = 0;
  for (let post = 0; post < 200 && status !== 429; post++)
    status = (await f.post('/sign-in')).status;
  expect(status).toBe(429);
  const limited = { status: 429, alert: 'Too many attempts from this network' };
  for (const path of ['/sign-in', '/setup', reset])
    expect(await shown(await f.post(path))).toEqual({ ...SIGN_IN, ...limited });
  expect(await shown(await f.post(invite))).toEqual({ ...INVITED, ...limited });
});

test('changing a password and making a reset link are refused without ending any access', async () => {
  const f = await routesWithPasswordsOff();
  const bo = await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' });
  await f.deps.sessions.startSession(bo.id);
  const before = stored(f);
  const failure = { code: 'forbidden', message: PASSWORDS_OFF };
  const change = { current: PASSWORD, next: NEW_PASSWORD };
  await refusal(await f.request('/me/password', 'POST', change), 403, failure);
  await refusal(await f.request(`/admin/members/${bo.id}/reset`, 'POST'), 403, failure);
  expect(stored(f)).toEqual(before);
  f.deps.oidc = undefined;
  expect((await f.request(`/admin/members/${bo.id}/reset`, 'POST')).status).toBe(201);
  expect((await f.request('/me/password', 'POST', change)).status).toBe(204);
});

test('organization sign-in is on without the switch, which is refused and left as it was', async () => {
  const f = await routesWithPasswordsOff();
  const path = '/admin/sign-in';
  const settings = {
    issuer: ORGANIZATION_ONLY.issuer,
    callback: `${f.deps.site.origin}/sign-in/oidc/callback`,
  };
  await success(await f.request(path), 200, { ...settings, enabled: true, only: true });
  for (const enabled of [true, false])
    await refusal(await f.request(path, 'PUT', { enabled }), 403, {
      code: 'forbidden',
      message: "Organization sign-in is turned on by the server's settings.",
    });
  f.deps.oidc = { ...ORGANIZATION_ONLY, only: undefined };
  await success(await f.request(path), 200, { ...settings, enabled: false, only: false });
});

test('an admin created from the settings signs in with the organization and stays linked', async () => {
  const client = { clientId: 'studio', clientSecret: 'client-secret-value' };
  const provider = startProvider(client);
  cleanups.push(() => provider.stop());
  const { deps } = await startAccounts(tempFolder('openstudio-organization-only-'), {
    oidc: { issuer: provider.issuer, ...client, only: true },
    firstAdmin: { email: 'dana@example.org', workspace: 'Metro Desk' },
  });
  const app = accountPages(deps);
  const signInAs = async (email: string) => {
    const start = await app.request(`${deps.site.origin}/sign-in/oidc`, {
      method: 'POST',
      headers: { origin: deps.site.origin },
    });
    const callback = await provider.authorize(start.headers.get('location') ?? '', {
      sub: 'dana-subject',
      email,
      email_verified: true,
    });
    const landed = await app.request(callback, { headers: cookieHeaders(start.headers) });
    return (await deps.sessions.resolve(cookieHeaders(landed.headers)))?.member;
  };
  const admin = {
    id: expect.any(String),
    name: 'dana',
    email: 'dana@example.org',
    role: 'admin' as const,
  };
  expect(await signInAs('dana@example.org')).toEqual(admin);
  expect(await signInAs('dana.ortiz@example.org')).toEqual(admin);
});
