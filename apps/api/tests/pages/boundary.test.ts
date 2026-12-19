/** Origin, network budgets and malformed user input across all accounts form endpoints. */
import { expect, test } from 'bun:test';
import { createInvite, createReset } from '../../src/accounts/links';
import { createRouter } from '../../src/router';
import { PASSWORD } from '../helpers/accounts';
import {
  expectPage,
  inviteHtml,
  NETWORK,
  pages,
  resetHtml,
  setupHtml,
  signInHtml,
  unusableHtml,
} from './fixtures';

test.each(['invite', 'reset'] as const)(
  '%s rejects unknown and valid-shaped unissued codes on GET and POST',
  async (kind) => {
    const f = await pages();
    for (const code of ['unknown', 'a'.repeat(22)]) {
      await expectPage(await f.get(`/${kind}/${code}`), 410, unusableHtml(kind));
      await expectPage(
        await f.post(`/${kind}/${code}`, { name: 'Dana', password: PASSWORD }),
        410,
        unusableHtml(kind),
      );
    }
  },
);

test.each(['/setup', '/sign-in', '/sign-out', '/invite/link', '/reset/link'])(
  'foreign Origin is refused before %s can change state',
  async (route) => {
    const f = await pages();
    let path: string = route;
    if (!f.admin) throw new Error('The origin fixture needs an admin.');
    if (route.startsWith('/invite/')) {
      const invite = createInvite(
        f.deps.db,
        { email: 'dana@example.org', role: 'member', createdBy: f.admin.id },
        f.deps.clock,
      );
      path = `/invite/${invite.code}`;
    }
    if (route.startsWith('/reset/')) {
      const reset = createReset(
        f.deps.db,
        { userId: f.admin.id, createdBy: f.admin.id },
        f.deps.clock,
      );
      path = `/reset/${reset.code}`;
    }
    const refusedHeaders: Record<string, string>[] = [
      { origin: 'https://evil.example' },
      { origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' },
      { origin: 'null' },
      { origin: 'null', 'sec-fetch-site': 'cross-site' },
    ];
    for (const headers of refusedHeaders) {
      const response = await f.post(path, { name: 'Dana', password: PASSWORD }, headers);
      expect([
        response.status,
        response.headers.get('location'),
        response.headers.get('set-cookie'),
        response.headers.get('cache-control'),
        response.headers.get('referrer-policy'),
        await response.text(),
      ]).toEqual([403, null, null, 'no-store', 'same-origin', '']);
    }
    const absent = await f.app.request(`${f.deps.site.origin}${path}`, { method: 'POST' });
    expect([absent.status, await absent.text()]).toEqual([403, '']);
  },
);

test.each([undefined, 'null'])(
  'a %s Origin with same-origin fetch metadata can post a form',
  async (origin) => {
    const f = await pages();
    const headers = new Headers({ 'sec-fetch-site': 'same-origin' });
    if (origin) headers.set('origin', origin);
    const response = await f.app.request(`${f.deps.site.origin}/setup`, {
      method: 'POST',
      headers,
    });
    expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
      303,
      '/sign-in',
      '',
    ]);
  },
);

test('sign-out answers its redirect after the form budget is spent and spends none of it', async () => {
  const f = await pages();
  const statuses = [];
  for (let i = 0; i < 30; i++) statuses.push((await f.post('/setup')).status);
  expect(statuses).toEqual(Array.from({ length: 30 }, () => 303));
  const out = await f.post('/sign-out');
  expect([out.status, out.headers.get('location'), await out.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
  expect((await f.post('/setup')).status).toBe(429);
});

test.each(['setup', 'sign-in', 'invite', 'reset'])(
  'the 31st form POST from one address renders the %s page with the network refusal',
  async (target) => {
    const f = await pages();
    if (!f.admin) throw new Error('The budget fixture needs an admin.');
    const invite = createInvite(
      f.deps.db,
      { email: 'dana@example.org', role: 'member', createdBy: f.admin.id },
      f.deps.clock,
    );
    const reset = createReset(
      f.deps.db,
      { userId: f.admin.id, createdBy: f.admin.id },
      f.deps.clock,
    );
    const statuses = [];
    for (let i = 0; i < 30; i++) statuses.push((await f.post('/setup')).status);
    expect(statuses).toEqual(Array.from({ length: 30 }, () => 303));
    let path = `/${target}`;
    let expected = signInHtml({ message: NETWORK });
    if (target === 'setup') expected = setupHtml({ workspace: 'Metro Desk', message: NETWORK });
    if (target === 'invite') {
      path += `/${invite.code}`;
      expected = inviteHtml(invite.code, {}, { message: NETWORK });
    }
    if (target === 'reset') {
      path += `/${reset.code}`;
      expected = resetHtml(reset.code, { message: NETWORK });
    }
    await expectPage(await f.post(path), 429, expected);
    const other = await f.app.request(
      `${f.deps.site.origin}/setup`,
      { method: 'POST', headers: { origin: f.deps.site.origin } },
      { remoteAddress: '203.0.113.2' },
    );
    expect([other.status, other.headers.get('location'), await other.text()]).toEqual([
      303,
      '/sign-in',
      '',
    ]);
    f.tick(600_000);
    const later = await f.post('/setup');
    expect([later.status, later.headers.get('location'), await later.text()]).toEqual([
      303,
      '/sign-in',
      '',
    ]);
  },
);

test.each([
  ['missing fields', undefined, undefined],
  ['non-form JSON', 'application/json', '{"email":"ada@example.org","password":"ignored"}'],
  ['plain text', 'text/plain', 'email=ada@example.org'],
  ['malformed multipart', 'multipart/form-data; boundary=missing', 'broken'],
] as const)(
  '%s is treated as empty credentials rather than 415',
  async (_label, contentType, body) => {
    const f = await pages();
    const headers = new Headers({ origin: f.deps.site.origin });
    if (contentType) headers.set('content-type', contentType);
    await expectPage(
      await f.app.request(`${f.deps.site.origin}/sign-in`, { method: 'POST', headers, body }),
      401,
      signInHtml({ message: 'Wrong email or password. Check both and try again.' }),
    );
  },
);

test('file-valued form fields are treated as empty text', async () => {
  const f = await pages();
  const body = new FormData();
  body.set('email', new File(['ada@example.org'], 'email.txt'));
  body.set('password', new File([PASSWORD], 'password.txt'));
  await expectPage(
    await f.app.request(`${f.deps.site.origin}/sign-in`, {
      method: 'POST',
      headers: { origin: f.deps.site.origin },
      body,
    }),
    401,
    signInHtml({ message: 'Wrong email or password. Check both and try again.' }),
  );
});

test('foreign form posts do not spend the same-origin address budget', async () => {
  const f = await pages();
  const statuses = [];
  for (let i = 0; i < 30; i++)
    statuses.push((await f.post('/setup', {}, { origin: 'https://evil.example' })).status);
  expect(statuses).toEqual(Array.from({ length: 30 }, () => 403));
  const response = await f.post('/setup');
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
});

test('account page middleware leaves sibling routes outside the form budget', async () => {
  const f = await pages();
  const app = createRouter();
  app.route('/', f.app);
  app.post('/sibling', (c) => c.text('A separate endpoint.'));
  const responses = [];
  for (let i = 0; i < 31; i++) {
    const response = await app.request('/sibling', { method: 'POST' });
    responses.push([response.status, response.headers.get('cache-control'), await response.text()]);
  }
  expect(responses).toEqual(Array.from({ length: 31 }, () => [200, null, 'A separate endpoint.']));
  const setup = await f.post('/setup');
  expect([setup.status, setup.headers.get('location'), await setup.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
});
