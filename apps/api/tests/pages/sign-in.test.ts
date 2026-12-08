/** Password sign-in pages, delays, redirect validation and session termination. */
import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { PASSWORD } from '../helpers/accounts';
import { expectPage, expectSignedIn, pages, signInHtml } from './fixtures';

const values = { email: 'ada@example.org', password: PASSWORD };
const member = { name: 'Ada', email: 'ada@example.org', role: 'admin' as const };

test('sign-in GET shows the whole form and hash-preserving script', async () => {
  const f = await pages();
  await expectPage(await f.get('/sign-in'), 200, signInHtml());
});

test('a password mismatch keeps the email and clears the password', async () => {
  const f = await pages();
  await expectPage(
    await f.post('/sign-in', { ...values, password: 'wrong' }),
    401,
    signInHtml({ values, message: 'Wrong email or password. Check both and try again.' }),
  );
});

test('sign-in wait reports the remaining seconds and Retry-After', async () => {
  const f = await pages();
  for (let i = 0; i < 4; i++) f.deps.backoff.failed(values.email);
  f.tick(1001);
  const response = await f.post('/sign-in', values);
  expect(response.headers.get('retry-after')).toBe('4');
  await expectPage(
    response,
    429,
    signInHtml({
      values,
      message:
        'Too many attempts. Wait 4 seconds, then try again. Each wrong password for this email adds to the wait.',
    }),
  );
});

test.each([
  ['', '/'],
  ['#/charts/abc', '/#/charts/abc'],
  ['https://evil.example', '/'],
  ['#/a#b', '/'],
  ['/x', '/'],
])('successful sign-in validates next=%s', async (next, redirect) => {
  const f = await pages();
  await expectSignedIn(f, await f.post('/sign-in', { ...values, next }), redirect, member);
});

test('loopback sign-in uses the plain session cookie', async () => {
  const f = await pages({ secure: false });
  await expectSignedIn(f, await f.post('/sign-in', values), '/', member);
});

test('sign-out clears cookies and invalidates the old session; GET has no sign-out route', async () => {
  const f = await pages();
  const cookie = await expectSignedIn(f, await f.post('/sign-in', values), '/', member);
  const get = await f.get('/sign-out');
  expect([get.status, await get.text()]).toEqual([404, '404 Not Found']);
  expect((await f.deps.sessions.resolve(new Headers({ cookie })))?.member).toEqual({
    id: expect.any(String),
    ...member,
  });
  const response = await f.post('/sign-out', {}, { cookie });
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
  expect(response.headers.getSetCookie()).toEqual([
    '__Host-openstudio_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
    '__Host-openstudio_session_data=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
    '__Host-openstudio_session_data=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
    'openstudio.dont_remember=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
  ]);
  expect(await f.deps.sessions.resolve(new Headers({ cookie }))).toBeNull();
});

test('sign-in escapes workspace names email and hidden next values', async () => {
  const f = await pages();
  f.deps.db
    .prepare('UPDATE setting SET value = ? WHERE key = ?')
    .run('<Metro> & "Desk"', 'workspace.name');
  await expectPage(
    await f.post('/sign-in', {
      email: 'a"<script>@example.org',
      password: 'bad',
      next: '#/"<script>',
    }),
    401,
    signInHtml({
      workspace: '&lt;Metro&gt; &amp; &quot;Desk&quot;',
      values: { email: 'a&quot;&lt;script&gt;@example.org', next: '#/&quot;&lt;script&gt;' },
      message: 'Wrong email or password. Check both and try again.',
    }),
  );
});

test('control characters in next redirect to the library without a header error', async () => {
  const f = await pages();
  for (const next of ['#/a\r\nLocation: https://evil.example', '#/a\u0000b']) {
    await expectSignedIn(f, await f.post('/sign-in', { ...values, next }), '/', member);
  }
});

test('a failed sign-in preserves the chart hash when the POST response has no hash', async () => {
  const f = await pages();
  const next = '#/charts/abc';
  const response = await f.post('/sign-in', { ...values, password: 'wrong', next });
  const html = await response.clone().text();
  await expectPage(
    response,
    401,
    signInHtml({
      values: { ...values, next },
      message: 'Wrong email or password. Check both and try again.',
    }),
  );
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .join('\n');
  for (const hash of ['', '#/charts/another']) {
    const field = { value: next };
    runInNewContext(script, { document: { getElementById: () => field }, location: { hash } });
    expect(field).toEqual({ value: hash || next });
    await expectSignedIn(
      f,
      await f.post('/sign-in', { ...values, next: field.value }),
      `/${hash || next}`,
      member,
    );
  }
});
