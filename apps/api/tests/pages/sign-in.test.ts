/** Password sign-in pages, delays, redirect validation and session termination. */
import { expect, test } from 'bun:test';
import { PASSWORD } from '../helpers/accounts';
import {
  expectPage,
  expectSignedIn,
  HELD,
  LINK_MESSAGE,
  pages,
  runPageScripts,
  signInHtml,
  tabStorage,
} from './fixtures';

const LINK = '#/open?openchart=10&spec=abc';
const values = { email: 'ada@example.org', password: PASSWORD };
const member = { name: 'Ada', email: 'ada@example.org', role: 'admin' as const };

function tabWithLink() {
  const tab = tabStorage();
  tab.items.set(HELD, LINK);
  return tab;
}

test('sign-in GET shows the whole form and hash-preserving script', async () => {
  const f = await pages();
  await expectPage(await f.get('/sign-in'), 200, signInHtml());
});

test('a password mismatch keeps the email and link message but clears the password', async () => {
  const f = await pages();
  const response = await f.post('/sign-in', { ...values, password: 'wrong' });
  const visit = runPageScripts(await response.clone().text(), '', tabWithLink());
  expect(visit.linkStatus.textContent).toBe(LINK_MESSAGE);
  await expectPage(
    response,
    401,
    signInHtml({ values, message: 'Wrong email or password. Check both and try again.' }),
  );
});

test('a sign-in wait keeps the link message and reports the remaining seconds and Retry-After', async () => {
  const f = await pages();
  for (let i = 0; i < 8; i++) f.deps.backoff.failed(values.email);
  f.tick(35000);
  const response = await f.post('/sign-in', values);
  expect(response.headers.get('retry-after')).toBe('45');
  const visit = runPageScripts(await response.clone().text(), '', tabWithLink());
  expect(visit.linkStatus.textContent).toBe(LINK_MESSAGE);
  await expectPage(
    response,
    429,
    signInHtml({
      values,
      retryAfterSeconds: 45,
      message:
        'Too many attempts. Wait 45 seconds, then try again. Each wrong password for this email adds to the wait.',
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
    .run('<script> & "Desk"', 'workspace.name');
  await expectPage(
    await f.post('/sign-in', {
      email: 'a"<script>@example.org',
      password: 'bad',
      next: '#/"<script>',
    }),
    401,
    signInHtml({
      workspace: '&lt;script&gt; &amp; &quot;Desk&quot;',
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
  const tab = tabWithLink();
  for (const hash of ['', '#/charts/another']) {
    const { next: carried, linkStatus } = runPageScripts(html, hash, tab);
    expect(linkStatus.textContent).toBe('');
    expect(carried).toEqual({ next: hash || next });
    await expectSignedIn(
      f,
      await f.post('/sign-in', { ...values, next: carried.next ?? '' }),
      `/${hash || next}`,
      member,
    );
  }
});

test('the fourth mismatch keeps its status and starts the five-second countdown', async () => {
  const f = await pages();
  for (let i = 0; i < 3; i++) f.deps.backoff.failed(values.email);
  const response = await f.post('/sign-in', { ...values, password: 'wrong' });
  expect(response.headers.get('retry-after')).toBe('5');
  await expectPage(
    response,
    401,
    signInHtml({
      values,
      retryAfterSeconds: 5,
      message: 'Wrong email or password. Check both and try again.',
    }),
  );
});

test('a chart link is held in the tab and the page opens the editor once', async () => {
  const f = await pages();
  const html = await (await f.get('/sign-in')).text();
  const tab = tabStorage();
  tab.items.set(HELD, '#/open?spec=earlier');
  const arrival = runPageScripts(html, LINK, tab);
  expect(arrival.linkStatus.textContent).toBe('');
  expect({ next: arrival.next, held: arrival.held, opened: arrival.opened }).toEqual({
    next: { next: '' },
    held: { [HELD]: LINK },
    opened: ['/'],
  });
  // Someone signed out comes back without a hash, and stays on the form.
  const back = runPageScripts(html, '', tab);
  expect(back.linkStatus.textContent).toBe(LINK_MESSAGE);
  expect({ next: back.next, held: back.held, opened: back.opened }).toEqual({
    next: { next: '' },
    held: { [HELD]: LINK },
    opened: [],
  });
});

test('on the demo a chart link opens the static editor at its own path', async () => {
  const f = await pages();
  f.deps.site.editorPath = '/app/';
  const html = await (await f.get('/sign-in')).text();
  expect(runPageScripts(html, LINK).opened).toEqual(['/app/']);
});

test.each(['access', 'write'] as const)(
  'a link the browser refuses to hold (%s) signs in to the empty link',
  async (refusal) => {
    const f = await pages();
    const tab = tabStorage(refusal);
    if (refusal === 'write') tab.items.set(HELD, '#/open?spec=earlier');
    const refused = runPageScripts(await (await f.get('/sign-in')).text(), LINK, tab);
    expect(refused.linkStatus.textContent).toBe('');
    expect({ next: refused.next, held: refused.held, opened: refused.opened }).toEqual({
      next: { next: '#/open' },
      held: {},
      opened: [],
    });
    const wrong = await f.post('/sign-in', { ...values, password: 'wrong', next: '#/open' });
    const again = runPageScripts(await wrong.text(), '', tab);
    expect(again.next).toEqual({ next: '#/open' });
    await expectSignedIn(
      f,
      await f.post('/sign-in', { ...values, ...again.next }),
      '/#/open',
      member,
    );
  },
);

test('a hash of exactly #/open takes precedence over a held link', async () => {
  const f = await pages();
  const arrival = runPageScripts(await (await f.get('/sign-in')).text(), '#/open', tabWithLink());
  expect(arrival.linkStatus.textContent).toBe('');
  expect({ next: arrival.next, held: arrival.held, opened: arrival.opened }).toEqual({
    next: { next: '#/open' },
    held: { [HELD]: LINK },
    opened: [],
  });
});

test('sign-in stays quiet without a readable chart link', async () => {
  const f = await pages();
  const html = await (await f.get('/sign-in')).text();
  const invalid = tabStorage();
  invalid.items.set(HELD, '#/chart/abc');
  for (const tab of [tabStorage(), invalid, tabStorage('access')]) {
    expect(runPageScripts(html, '', tab).linkStatus.textContent).toBe('');
  }
});

test('the library hash leaves a held link as the sign-in destination', async () => {
  const f = await pages();
  const visit = runPageScripts(await (await f.get('/sign-in')).text(), '#/', tabWithLink());
  expect([visit.next, visit.linkStatus.textContent]).toEqual([{ next: '#/' }, LINK_MESSAGE]);
});

test('an organization refusal keeps another chart ahead of the held link', async () => {
  const f = await pages();
  const next = '#/chart/abc';
  const refusal = await f.post('/sign-in/oidc', { next });
  expect(refusal.status).toBe(403);
  const visit = runPageScripts(await refusal.text(), '', tabWithLink());
  expect([visit.next, visit.linkStatus.textContent]).toEqual([{ next }, '']);
});
