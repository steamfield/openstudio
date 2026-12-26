/**
 * The demo's request-access pages through the real accounts app and SQLite: the public form, the
 * private request page in each stage, and the one invite an approved request may create at a time.
 */
import { afterEach, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { addRequest, MAX_PENDING_REQUESTS, RETENTION_MS } from '../../src/access-requests/store';
import { INVITE_MS } from '../../src/accounts/links';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { accountsDeps, addMember, PASSWORD, setUp, signIn } from '../helpers/accounts';

const opened: ReturnType<typeof accountsDeps>[] = [];
afterEach(() => {
  for (const deps of opened.splice(0)) deps.db.close();
});

const rae = {
  name: 'Rae Okafor',
  email: 'rae@example.org',
  organization: 'Valley Ledger',
  note: 'County election results',
  website: '',
};

/** Builds the real accounts app as the demo runs it, with a movable clock and captured logs. */
async function demo(options: { setup?: boolean; demo?: boolean } = {}) {
  let time = Date.now();
  const deps = accountsDeps({ now: () => time });
  opened.push(deps);
  if (options.setup !== false) await setUp(deps);
  if (options.demo !== false) deps.site.editorPath = '/app/';
  const logs: string[] = [];
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: '',
    folder: '/desk',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('debug', { write: (line: string) => logs.push(line) }),
  });
  const origin = deps.site.origin;
  const send = (path: string, init: RequestInit = {}, address = '192.0.2.30') =>
    app.request(
      origin + path,
      { ...init, headers: { host: deps.site.host, ...init.headers } },
      { remoteAddress: address },
    );
  return {
    deps,
    logs,
    advance: (ms: number) => {
      time += ms;
    },
    get: (path: string) => send(path),
    post: (path: string, form: Record<string, string> = {}, headers: Record<string, string> = {}) =>
      send(path, {
        method: 'POST',
        headers: { origin, ...headers },
        body: new URLSearchParams(form),
      }),
    /** Calls an admin endpoint as a signed-in browser with its CSRF value. */
    admin: async (path: string, method = 'GET', email = 'ada@example.org') => {
      const browser = await signIn(deps, email);
      return send(`/_studio/v1${path}`, {
        method,
        headers: { origin, cookie: browser.cookie, 'x-openstudio-token': browser.csrf },
      });
    },
    send,
  };
}
type Demo = Awaited<ReturnType<typeof demo>>;

/** Sends Rae's request and returns its private path. */
async function requested(f: Demo, form: Record<string, string> = rae) {
  const response = await f.post('/request-access', form);
  expect(response.status).toBe(303);
  return response.headers.get('location') ?? '';
}

/** Approves (or declines) the only pending request through the admin API. */
async function decide(f: Demo, action: 'approve' | 'decline') {
  const list = await (await f.admin('/admin/access-requests')).json();
  const id: string = list.requests[0].id;
  expect((await f.admin(`/admin/access-requests/${id}/${action}`, 'POST')).status).toBe(200);
  return id;
}

/** The page's main region, status and privacy headers. */
async function page(response: Response) {
  const body = await response.text();
  return {
    status: response.status,
    cache: response.headers.get('cache-control'),
    referrer: response.headers.get('referrer-policy'),
    main: body.match(/<main>([\s\S]*)<\/main>/)?.[1] ?? body,
  };
}

const remember = (path: string) =>
  `<script>try{localStorage.setItem("openstudio:access-request","${path}")}catch{}</script>`;
const approvedMain = (path: string) =>
  `<h1>Approved</h1><p class="lede">Create your account. The invite works once, for 7 days.</p><form method="post" action="${path}"><div class="actions"><button type="submit">Create your account</button></div></form>${remember(path)}`;
const openMain = (path: string) =>
  `<h1>Approved</h1><p class="lede">Your invite is open. Use the invite page you opened; after the invite expires you can create a new one here.</p>${remember(path)}`;
const usedMain = (path: string) =>
  `<h1>Approved</h1><p class="lede">Your account has been created. <a href="/sign-in">Sign in</a></p>${remember(path)}`;
const withdrawnMain = (path: string) =>
  `<h1>Invite withdrawn</h1><p class="lede">This invite is no longer available. <a href="/request-access">Send a new request</a> if you still need access.</p>${remember(path)}`;
const unknownMain =
  '<h1>Request not found</h1><p class="lede">This request link is unknown, or the request was deleted 30 days after submission or a decision.</p><p><a href="/request-access">Request access</a></p>';
const privately = { cache: 'no-store', referrer: 'no-referrer' };

/** The rows a request left, with its invite links. */
function stored(f: Demo) {
  return {
    requests: f.deps.db.prepare('SELECT email, status FROM access_request').all(),
    invites: f.deps.db
      .prepare<{ email: string; role: string; usedAt: number | null }>(
        'SELECT email, role, usedAt FROM link ORDER BY createdAt',
      )
      .all(),
  };
}

test('an ordinary install sends request pages to sign-in and serves no request list', async () => {
  const f = await demo({ demo: false });
  const replies = [
    await f.get('/request-access'),
    await f.post('/request-access', rae),
    await f.get('/request/AAAAAAAAAAAAAAAAAAAAAA'),
    await f.admin('/admin/access-requests'),
  ];
  expect(replies.map((reply) => [reply.status, reply.headers.get('location')])).toEqual([
    [303, '/sign-in'],
    [303, '/sign-in'],
    [303, '/sign-in'],
    [404, null],
  ]);
  expect(stored(f).requests).toEqual([]);
});

test('before setup the request form redirects to setup like every other page', async () => {
  const f = await demo({ setup: false });
  const replies = [await f.get('/request-access'), await f.post('/request-access', rae)];
  expect(replies.map((reply) => [reply.status, reply.headers.get('location')])).toEqual([
    [303, '/setup'],
    [303, '/setup'],
  ]);
  expect(stored(f).requests).toEqual([]);
});

test('a signed-out visitor sees the form without a referrer and keeps typed values on a refusal', async () => {
  const f = await demo();
  const form = await page(await f.get('/request-access'));
  expect(form.status).toBe(200);
  expect([form.cache, form.referrer]).toEqual([privately.cache, privately.referrer]);
  expect(form.main).toBe(
    '<h1>Request access</h1><p class="lede">Publishing on this demo needs an account. An admin reads each request. No email is sent: the next page has a private link that shows the answer.</p><form method="post" action="/request-access"><div class="field"><label for="name">Your name</label><input id="name" name="name" type="text" autocomplete="name" value="" required></div><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" value="" required></div><div class="field"><label for="organization">Organization</label><input id="organization" name="organization" type="text" autocomplete="organization" value="" required></div><div class="field"><label for="note">What do you want to publish?</label><input id="note" name="note" type="text" autocomplete="off" value="" required></div><div class="field" hidden><label for="website">Website</label><input id="website" name="website" type="text" autocomplete="off" tabindex="-1"></div><div class="actions"><button type="submit">Send request</button></div></form>',
  );
  const refused = await page(
    await f.post('/request-access', { ...rae, name: '<b>Rae</b>', email: 'rae' }),
  );
  expect(refused.status).toBe(400);
  expect(refused.main).toContain(
    '<input id="name" name="name" type="text" autocomplete="name" value="&lt;b&gt;Rae&lt;/b&gt;" required>',
  );
  expect(refused.main).toContain(
    '<input id="email" name="email" type="email" autocomplete="email" value="rae" required aria-describedby="email-error" aria-invalid="true"><p class="error" id="email-error" role="alert">Enter an email address like dana@example.org.</p>',
  );
  expect(stored(f).requests).toEqual([]);
});

test.each([
  ['an empty name', { name: ' ' }, 'name', 'Enter a name.'],
  [
    'an oversized name',
    { name: 'n'.repeat(101) },
    'name',
    'Use a name of 100 characters or fewer.',
  ],
  ['an empty organization', { organization: '' }, 'organization', 'Enter your organization.'],
  [
    'an oversized organization',
    { organization: 'o'.repeat(201) },
    'organization',
    'Use 200 characters or fewer.',
  ],
  ['an empty note', { note: '' }, 'note', 'Say what you want to publish.'],
  ['an oversized note', { note: 'n'.repeat(1001) }, 'note', 'Use 1000 characters or fewer.'],
])('refuses %s beside its field and stores nothing', async (_, change, name, message) => {
  const f = await demo();
  const refused = await page(await f.post('/request-access', { ...rae, ...change }));
  expect(refused.status).toBe(400);
  expect(refused.main).toContain(
    `aria-describedby="${name}-error" aria-invalid="true"><p class="error" id="${name}-error" role="alert">${message}</p>`,
  );
  expect(stored(f).requests).toEqual([]);
});

test('a filled honeypot is refused and stores nothing', async () => {
  const f = await demo();
  const refused = await page(
    await f.post('/request-access', { ...rae, website: 'http://spam.test' }),
  );
  expect([
    refused.status,
    refused.main.match(/role="alert"><p class="notice-title">.*?<\/svg>(.*?)<\/p>/)?.[1],
  ]).toEqual([400, 'This request could not be sent.']);
  expect(stored(f).requests).toEqual([]);
});

test('a request is kept pending behind a private link this browser remembers', async () => {
  const f = await demo();
  const path = await requested(f);
  expect(path).toMatch(/^\/request\/[A-Za-z0-9_-]{22}$/);
  expect(await page(await f.get(path))).toEqual({
    status: 200,
    ...privately,
    main: `<h1>Pending</h1><p class="lede">An admin hasn&#39;t decided yet. Keep this page&#39;s link: it is the only way back to your request, and this browser remembers it.</p>${remember(path)}`,
  });
  expect(stored(f)).toEqual({
    requests: [{ email: 'rae@example.org', status: 'pending' }],
    invites: [],
  });
  // The token is stored only as its hash, and no log line carries it.
  const token = path.split('/').at(-1) ?? '';
  expect(JSON.stringify(f.deps.db.prepare('SELECT * FROM access_request').all())).not.toContain(
    token,
  );
  expect(f.logs.filter((line) => line.includes('/request/')).length).toBeGreaterThan(0);
  expect(f.logs.filter((line) => line.includes(token))).toEqual([]);
});

test('a pending request refuses to create an invite', async () => {
  const f = await demo();
  const path = await requested(f);
  expect((await page(await f.post(path))).status).toBe(409);
  expect(stored(f).invites).toEqual([]);
});

test('a declined request says so and never creates an invite', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'decline');
  const expected = `<h1>Declined</h1><p class="lede">An admin declined this request. You can still run OpenStudio yourself.</p>${remember(path)}`;
  expect(await page(await f.get(path))).toEqual({ status: 200, ...privately, main: expected });
  expect(await page(await f.post(path))).toEqual({ status: 409, ...privately, main: expected });
  expect(stored(f).invites).toEqual([]);
});

test('approving records the decision, and the requester creates one member invite and joins', async () => {
  const f = await demo();
  const path = await requested(f);
  expect((await page(await f.get(path))).main).toContain('<h1>Pending</h1>');
  await decide(f, 'approve');
  expect(stored(f).invites).toEqual([]);
  expect(await page(await f.get(path))).toEqual({
    status: 200,
    ...privately,
    main: approvedMain(path),
  });
  const created = await f.post(path);
  expect([created.status, created.headers.get('referrer-policy')]).toEqual([303, 'no-referrer']);
  const invitePath = created.headers.get('location') ?? '';
  expect(invitePath).toMatch(/^\/invite\/[A-Za-z0-9_-]{22}$/);
  expect(stored(f).invites).toEqual([{ email: 'rae@example.org', role: 'member', usedAt: null }]);
  expect(await page(await f.get(path))).toEqual({
    status: 200,
    ...privately,
    main: openMain(path),
  });
  // On the demo, a new member lands on a page that opens the editor.
  const joined = await f.post(invitePath, { name: 'Rae Okafor', password: PASSWORD });
  expect([joined.status, (await page(joined)).main]).toEqual([
    200,
    expect.stringContaining("You're signed in."),
  ]);
  expect(await page(await f.get(path))).toEqual({
    status: 200,
    ...privately,
    main: usedMain(path),
  });
});

test('a second press while the invite is open creates no other invite', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  const [first, second] = await Promise.all([f.post(path), f.post(path)]);
  expect([first.status, second.status].sort()).toEqual([303, 409]);
  expect((await page(await f.post(path))).main).toBe(openMain(path));
  expect(stored(f).invites).toHaveLength(1);
});

test('after the invite expires unused, the request issues a new one that works', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  const old = (await f.post(path)).headers.get('location') ?? '';
  f.advance(INVITE_MS);
  expect((await page(await f.get(path))).main).toBe(approvedMain(path));
  const renewed = await f.post(path);
  const next = renewed.headers.get('location') ?? '';
  expect([renewed.status, next === old]).toEqual([303, false]);
  expect((await f.get(old)).status).toBe(410);
  expect((await f.get(next)).status).toBe(200);
  expect(stored(f).invites.map((invite) => invite.usedAt)).toEqual([null, null]);
});

test('a used invite is never reissued, even after it would have expired', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  const invitePath = (await f.post(path)).headers.get('location') ?? '';
  await f.post(invitePath, { name: 'Rae Okafor', password: PASSWORD });
  f.advance(INVITE_MS);
  expect(await page(await f.post(path))).toEqual({
    status: 409,
    ...privately,
    main: usedMain(path),
  });
  expect(stored(f).invites).toHaveLength(1);
});

test('a used invite is not reissued after its member was removed', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  const invitePath = (await f.post(path)).headers.get('location') ?? '';
  await f.post(invitePath, { name: 'Rae Okafor', password: PASSWORD });
  const members: { id: string; email: string }[] = await (await f.admin('/admin/members')).json();
  const raeId = members.find((member) => member.email === 'rae@example.org')?.id;
  expect((await f.admin(`/admin/members/${raeId}`, 'DELETE')).status).toBe(204);
  f.advance(INVITE_MS);
  expect(await page(await f.post(path))).toEqual({
    status: 409,
    ...privately,
    main: usedMain(path),
  });
  expect(stored(f).invites).toEqual([
    { email: 'rae@example.org', role: 'member', usedAt: expect.any(Number) },
  ]);
});

test('an approval nobody used creates no invite once its email was a member and was removed', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  const member = await addMember(f.deps, { name: rae.name, email: rae.email });
  expect((await page(await f.get(path))).main).toBe(usedMain(path));
  expect((await f.admin(`/admin/members/${member.id}`, 'DELETE')).status).toBe(204);
  expect(await page(await f.post(path))).toEqual({
    status: 409,
    ...privately,
    main: withdrawnMain(path),
  });
  expect(stored(f).invites).toEqual([]);
});

test('a revoked invite is never reissued, even after it would have expired', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  await f.post(path);
  const [invite] = await (await f.admin('/admin/invites')).json();
  expect((await f.admin(`/admin/invites/${invite.id}`, 'DELETE')).status).toBe(204);
  expect((await page(await f.get(path))).main).toBe(withdrawnMain(path));
  f.advance(INVITE_MS);
  expect(await page(await f.post(path))).toEqual({
    status: 409,
    ...privately,
    main: withdrawnMain(path),
  });
  expect(stored(f).invites).toEqual([]);
});

test.each([
  ['a malformed token', '/request/not-a-token'],
  ['an unknown token', '/request/AAAAAAAAAAAAAAAAAAAAAA'],
])('%s shows a not-found page that nothing remembers', async (_, path) => {
  const f = await demo();
  await requested(f);
  await decide(f, 'approve');
  expect(await page(await f.get(path))).toEqual({ status: 404, ...privately, main: unknownMain });
  expect(await page(await f.post(path))).toEqual({ status: 404, ...privately, main: unknownMain });
  expect(stored(f).invites).toEqual([]);
});

test('both forms refuse a post from another origin', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  const elsewhere = { origin: 'https://elsewhere.example' };
  const replies = [
    await f.post('/request-access', rae, elsewhere),
    await f.post(path, {}, elsewhere),
  ];
  expect(replies.map((reply) => reply.status)).toEqual([403, 403]);
  expect(stored(f)).toEqual({
    requests: [{ email: 'rae@example.org', status: 'approved' }],
    invites: [],
  });
});

test('request posts share the address budget of the other account forms', async () => {
  const f = await demo();
  for (let post = 0; post < 30; post++) await f.post('/sign-in', { email: 'x@example.org' });
  const limited = await page(await f.post('/request-access', rae));
  expect([limited.status, limited.main]).toEqual([
    429,
    expect.stringContaining('Too many attempts from this network'),
  ]);
  expect(limited.main).toContain('<h1>Request access</h1>');
  expect(stored(f).requests).toEqual([]);
});

test('a full queue refuses new requests until old undecided ones are deleted after 30 days', async () => {
  const f = await demo();
  const input = { name: 'Old', email: 'old@example.org', organization: 'Desk', note: 'Charts' };
  for (let n = 0; n < MAX_PENDING_REQUESTS; n++) addRequest(f.deps.db, input, f.deps.clock);
  const full = await page(await f.post('/request-access', rae));
  expect([full.status, full.main]).toEqual([
    503,
    expect.stringContaining('Requests are closed for now. Try again in a few days.'),
  ]);
  f.advance(RETENTION_MS);
  await requested(f);
  expect(stored(f).requests).toEqual([{ email: 'rae@example.org', status: 'pending' }]);
});

test('a declined request and its contact details are deleted 30 days after the decision', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'decline');
  f.advance(RETENTION_MS - 1);
  expect((await f.get(path)).status).toBe(200);
  f.advance(1);
  expect(await page(await f.get(path))).toEqual({ status: 404, ...privately, main: unknownMain });
  expect(stored(f).requests).toEqual([]);
});

test('an approved request stops authorizing invites 30 days after approval', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  f.advance(RETENTION_MS);
  expect(await page(await f.post(path))).toEqual({ status: 404, ...privately, main: unknownMain });
  expect(stored(f)).toEqual({ requests: [], invites: [] });
});

test('a limited claim stays on the approved private page and issues no invite', async () => {
  const f = await demo();
  const path = await requested(f);
  await decide(f, 'approve');
  for (let i = 0; i < 30; i++) await f.post('/sign-in', { email: 'x@example.org' });
  const limited = await page(await f.post(path));
  expect(limited.status).toBe(429);
  expect(limited.main).toContain('Too many attempts from this network');
  expect(limited.main).toContain(remember(path));
  expect(limited.main).toContain('Create your account');
  expect(stored(f).invites).toEqual([]);
});

test('removing the second administrator who approved a request withdraws their open invite', async () => {
  const f = await demo();
  const approver = await addMember(f.deps, {
    name: 'Zoe',
    email: 'zoe@example.org',
    role: 'admin',
  });
  const path = await requested(f);
  const { requests } = await (await f.admin('/admin/access-requests')).json();
  const id = requests[0].id;
  expect(
    (await f.admin(`/admin/access-requests/${id}/approve`, 'POST', approver.email)).status,
  ).toBe(200);
  expect(f.deps.db.prepare('SELECT decidedBy FROM access_request WHERE id=?').get(id)).toEqual({
    decidedBy: approver.id,
  });
  expect((await f.post(path)).status).toBe(303);
  expect((await f.admin(`/admin/members/${approver.id}`, 'DELETE')).status).toBe(204);
  expect((await page(await f.get(path))).main).toBe(withdrawnMain(path));
});
