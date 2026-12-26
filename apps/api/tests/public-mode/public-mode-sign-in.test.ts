/** Covers public mode's Host check, sign-in page, cookies, token links, origin checks and MCP access. */
import { expect, test } from 'bun:test';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { parseProject } from '@openstudio/core/project';
import type { Site } from '../../src/public-url';
import { HELD, LINK_MESSAGE, runPageScripts, tabStorage } from '../pages/fixtures';
import {
  CLEARED,
  COOKIE,
  chart,
  EDITOR,
  fixture,
  HOST,
  LIMITED,
  MISMATCH,
  mcpCall,
  ORIGIN,
  presence,
  publicApp,
  response,
  SECURE,
  SET_COOKIE,
  SIGN_IN,
  SITE,
  signIn,
  summary,
  TOKEN,
  wrong,
  wrongHost,
} from './public-mode.test-support';

test('the configured host and loopback are answered, and every other host gets the 421 page', async () => {
  const { send } = await publicApp();
  for (const host of [HOST, 'Charts.LocalTest.ME', '127.0.0.1:6170', 'localhost:6170']) {
    const response = await send('/_studio/v1/health', { headers: { host } });
    expect([host, response.status]).toEqual([host, 200]);
  }
  for (const host of [
    'evil.test',
    `${HOST}.evil.test`,
    `evil.${HOST}`,
    `${HOST}:8443`,
    'xcharts.localtest.me',
  ]) {
    const response = await send('/', { headers: { host } });
    expect([response.status, response.headers.get('content-type'), await response.text()]).toEqual([
      421,
      'text/html; charset=UTF-8',
      wrongHost(host),
    ]);
  }
});

test('the 421 page escapes the requested host', async () => {
  const { send } = await publicApp();
  const response = await send('/', { headers: { host: 'a<b"c' } });
  expect([response.status, await response.text()]).toEqual([421, wrongHost('a&lt;b&quot;c')]);
});

test('local mode still answers a domain host with an empty 421', async () => {
  const { send } = await publicApp(null);
  const response = await send('/', { headers: { host: HOST } });
  expect([response.status, await response.text()]).toEqual([421, '']);
});

test('an unsigned visit gets the sign-in page with a same-origin referrer policy', async () => {
  const { send } = await publicApp();
  for (const path of ['/', '/assets/editor.js', '/nested/editor']) {
    const response = await send(path);
    expect([
      response.status,
      response.headers.get('content-type'),
      response.headers.get('referrer-policy'),
      response.headers.get('cache-control'),
      response.headers.get('set-cookie'),
      await response.text(),
    ]).toEqual([401, 'text/html; charset=UTF-8', 'same-origin', 'no-store', null, SIGN_IN]);
  }
});

test('signing in with the right token sets a secure cookie that opens the editor', async () => {
  const { send } = await publicApp();
  const wrong = await send('/sign-in', signIn('wrong'));
  expect(await summary(wrong)).toEqual([401, null, null, MISMATCH]);
  const right = await send('/sign-in', signIn(TOKEN));
  expect(await summary(right)).toEqual([303, `${ORIGIN}/`, SET_COOKIE, '']);
  const opened = await send('/', { headers: { cookie: COOKIE } });
  expect([opened.status, await opened.text()]).toEqual([200, EDITOR]);
});

test('a wrong cookie is cleared, shows the sign-in page and counts toward the limit', async () => {
  const { send } = await publicApp();
  const cleared = `__Host-openstudio_token=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = await send('/', {
      headers: { cookie: `__Host-openstudio_token=stale-${attempt}` },
    });
    expect(await summary(response)).toEqual([401, null, cleared, SIGN_IN]);
  }
  expect(await summary(await send('/sign-in', signIn(TOKEN)))).toEqual([429, null, null, LIMITED]);
});

test('an http public URL sets a plain cookie and redirects to its own origin', async () => {
  const site: Site = {
    origin: 'http://lan.test:8080',
    host: 'lan.test:8080',
    secure: false,
    trustProxy: false,
  };
  const { send } = await publicApp(site);
  const response = await send('/sign-in', signIn(TOKEN, { origin: site.origin }));
  expect(await summary(response)).toEqual([
    303,
    'http://lan.test:8080/',
    `openstudio_token=${TOKEN}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax`,
    '',
  ]);
  const opened = await send('/', { headers: { cookie: `openstudio_token=${TOKEN}` } });
  expect([opened.status, await opened.text()]).toEqual([200, EDITOR]);
});

test.each([
  ['a foreign origin', { origin: 'https://evil.test' }],
  ['the http scheme of the site', { origin: `http://${HOST}` }],
  ['a null origin', { origin: 'null' }],
  ['a null origin from another site', { origin: 'null', 'sec-fetch-site': 'cross-site' }],
  ['no origin from another site', { 'sec-fetch-site': 'cross-site' }],
  ['no origin and no fetch metadata', {}],
])('a sign-in post with %s is refused', async (_label, headers) => {
  const { send } = await publicApp();
  const response = await send('/sign-in', signIn(TOKEN, headers));
  expect(await summary(response)).toEqual([403, null, null, '']);
});

test.each([
  ['the site origin', { origin: ORIGIN }],
  ['no origin from the same origin', { 'sec-fetch-site': 'same-origin' }],
  ['a null origin from the same origin', { origin: 'null', 'sec-fetch-site': 'same-origin' }],
])('a sign-in post with %s is accepted', async (_label, headers) => {
  const { send } = await publicApp();
  const response = await send('/sign-in', signIn(TOKEN, headers));
  expect(await summary(response)).toEqual([303, `${ORIGIN}/`, SET_COOKIE, '']);
});

test('the token link signs in and redirects to the public origin without its query', async () => {
  const { send } = await publicApp();
  for (const path of ['/', '/nested/editor']) {
    const response = await send(`${path}?token=${TOKEN}&extra=removed`);
    expect(await summary(response)).toEqual([303, `${ORIGIN}${path}`, SET_COOKIE, '']);
  }
});

test('studio writes need the site origin', async () => {
  const { send } = await publicApp();
  const accepted = await send('/_studio/v1/presence', presence({ origin: ORIGIN }));
  expect([accepted.status, await accepted.text()]).toEqual([204, '']);
  for (const origin of [`http://${HOST}`, 'http://127.0.0.1:6170', 'https://evil.test']) {
    const refused = await send('/_studio/v1/presence', presence({ origin }));
    expect([origin, refused.status, await refused.text()]).toEqual([origin, 403, '']);
  }
});

test('MCP takes the bearer from the site origin and links charts at the public origin', async () => {
  const { send } = await publicApp();
  const refused = await send('/mcp', mcpCall({ origin: ORIGIN }));
  expect([refused.status, await refused.text()]).toEqual([403, '']);
  const foreign = await send(
    '/mcp',
    mcpCall({ origin: 'http://127.0.0.1:6170', authorization: `Bearer ${TOKEN}` }),
  );
  expect([foreign.status, await foreign.text()]).toEqual([403, '']);
  const read = await send(
    '/mcp',
    mcpCall({ origin: ORIGIN, authorization: `Bearer ${TOKEN}` }, 'read_chart', {
      id: 'public-chart',
    }),
  );
  expect(read.status).toBe(200);
  expect(await read.json()).toEqual({
    jsonrpc: '2.0',
    id: 1,
    result: {
      content: [
        {
          type: 'text',
          text: [
            'Chart: public-chart',
            renderContext(
              buildAssistantContext(parseProject(chart.body), { sendRows: true }),
              'mcp',
            ),
            'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
            'Horizontal spacing follows elapsed time.',
            'Publication (inChart means present in prepared data).\nPublish CSV: 30 rows, "year", "revenue", "company".\nEmbed: 30 rows, "year", "revenue", "company".\nGet the data: off.\nStays in the project: none.',
            'Revision: 1',
            `Editor: ${ORIGIN}/#/chart/public-chart`,
          ].join('\n\n'),
        },
      ],
    },
  });
});

test('with trust proxy a forwarded plain-http request is sent to the https origin', async () => {
  const { send } = await publicApp({ ...SECURE, trustProxy: true });
  const forwarded = await send('/nested/editor?x=1', { headers: { 'x-forwarded-proto': 'http' } });
  expect(await summary(forwarded)).toEqual([308, `${ORIGIN}/nested/editor?x=1`, null, '']);
  const secure = await send('/', { headers: { 'x-forwarded-proto': 'https' } });
  expect(await summary(secure)).toEqual([401, null, null, SIGN_IN]);
});

test('without trust proxy the forwarded protocol is ignored', async () => {
  const { send } = await publicApp();
  const response = await send('/', { headers: { 'x-forwarded-proto': 'http' } });
  expect(await summary(response)).toEqual([401, null, null, SIGN_IN]);
});

test('public API roots and descendants keep API refusals while similar editor paths require sign-in', async () => {
  const { send } = fixture();
  const results = [];
  for (const path of ['/_studio', '/_studio/unknown', '/mcp', '/mcp/unknown']) {
    const result = await send(path);
    results.push([path, ...(await response(result))]);
  }
  for (const path of ['/_studioish', '/mcpish']) {
    const result = await send(path);
    results.push([path, ...(await response(result))]);
  }
  const health = await send('/_studio/v1/health');
  expect([results, [health.status, await health.json()]]).toEqual([
    [
      ['/_studio', 403, null, 'no-referrer', null, ''],
      ['/_studio/unknown', 403, null, 'no-referrer', null, ''],
      ['/mcp', 403, null, 'no-referrer', null, ''],
      ['/mcp/unknown', 403, null, 'no-referrer', null, ''],
      ['/_studioish', 401, null, 'same-origin', 'no-store', SIGN_IN],
      ['/mcpish', 401, null, 'same-origin', 'no-store', SIGN_IN],
    ],
    [200, { version: 'test' }],
  ]);
});

test('missing and invalid loopback Hosts receive the exact public 421 page', async () => {
  const { send, missingHost } = fixture();
  for (const host of ['', '127.0.0.1:65536', '[::1]:99999', 'localhost:abc']) {
    const result = await send('/', { host });
    expect([result.status, await result.text()]).toEqual([
      421,
      `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${SITE.origin}, and the request asked for ${host}.</p></html>`,
    ]);
  }
  const result = await missingHost();
  expect([result.status, await result.text()]).toEqual([
    421,
    `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${SITE.origin}, and the request asked for .</p></html>`,
  ]);
});

test('malformed query and cookie tokens are counted refusals with private sign-in pages', async () => {
  const { send } = fixture();
  for (let attempt = 0; attempt < 5; attempt++) {
    expect(await response(await send(`/?token=%E0%A4%A${attempt}`))).toEqual([
      401,
      null,
      'same-origin',
      'no-store',
      MISMATCH,
    ]);
    expect(
      await response(await send('/', { cookie: `__Host-openstudio_token=%E0%A4%A${attempt + 5}` })),
    ).toEqual([401, CLEARED, 'same-origin', 'no-store', SIGN_IN]);
  }
  expect(await response(await send('/'))).toEqual([429, null, 'same-origin', 'no-store', LIMITED]);
});

test('loopback public requests stay on the public origin and require the editor token', async () => {
  const { send } = fixture();
  for (const host of ['localhost:6170', '[::1]:6170']) {
    const result = await send('/', { host });
    expect([result.headers.get('location'), ...(await response(result))]).toEqual([
      null,
      401,
      null,
      'same-origin',
      'no-store',
      SIGN_IN,
    ]);
  }
});

test('public preflights stay 405 while blocked APIs precede origin checks', async () => {
  const { send } = fixture();
  const results = [];
  for (const path of ['/mcp', '/nested/editor']) {
    const result = await send(path, {}, { method: 'OPTIONS' });
    results.push([result.status, await result.text()]);
  }
  for (let attempt = 0; attempt < 10; attempt++) await send(wrong(attempt));
  for (const path of ['/mcp', '/_studio/v1/presence']) {
    const result = await send(
      path,
      { origin: 'https://evil.test', 'content-type': 'text/plain' },
      {
        method: 'POST',
        body: 'wrong',
      },
    );
    results.push([result.status, await result.text()]);
  }
  expect(results).toEqual([
    [405, ''],
    [405, ''],
    [429, ''],
    [429, ''],
  ]);
});

test.each(['/a%0d%0aX:%20y', '/caf%C3%A9'])(
  'public token and proxy redirects preserve the encoded path %s',
  async (path) => {
    const { send } = fixture();
    const exchanged = await send(`${path}?token=${TOKEN}&extra=removed`);
    const forwarded = await send(`${path}?x=1`, { 'x-forwarded-proto': 'http' });
    expect([
      [
        exchanged.status,
        exchanged.headers.get('location'),
        ...(await response(exchanged)).slice(1),
      ],
      [
        forwarded.status,
        forwarded.headers.get('location'),
        forwarded.headers.get('set-cookie'),
        await forwarded.text(),
      ],
    ]).toEqual([
      [
        303,
        `${SITE.origin}${path}`,
        `__Host-openstudio_token=${TOKEN}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`,
        'no-referrer',
        'no-store',
        '',
      ],
      [308, `${SITE.origin}${path}?x=1`, null, ''],
    ]);
  },
);

/** The token page as the server delivers it on a first visit. */
async function tokenPage(send: Awaited<ReturnType<typeof publicApp>>['send']) {
  return (await send('/')).text();
}

test('the token page holds a chart link in the tab, and a newer link replaces it', async () => {
  const { send } = await publicApp();
  const tab = tabStorage();
  const visit = runPageScripts(await tokenPage(send), '#/open?spec=first', tab);
  expect(visit.linkStatus.textContent).toBe(LINK_MESSAGE);
  expect([visit.held, visit.form, visit.opened]).toEqual([
    { [HELD]: '#/open?spec=first' },
    { action: '/sign-in' },
    [],
  ]);
  visit.changeHash('#/open?spec=second');
  expect([Object.fromEntries(tab.items), visit.form]).toEqual([
    { [HELD]: '#/open?spec=second' },
    { action: '/sign-in' },
  ]);
});

test.each(['access', 'write'] as const)(
  'a token page that cannot hold a link (%s) ends at the empty link, also after a refusal',
  async (refusal) => {
    const { send } = await publicApp();
    const visit = runPageScripts(await tokenPage(send), '#/open?spec=abc', tabStorage(refusal));
    expect(visit.linkStatus.textContent).toBe('');
    expect([visit.held, visit.form]).toEqual([{}, { action: '/sign-in#/open' }]);
    const mismatch = await (await send('/sign-in', signIn('wrong'))).text();
    for (let attempt = 0; attempt < 10; attempt++) await send(wrong(attempt));
    const limited = await (await send('/sign-in', signIn(TOKEN))).text();
    expect([mismatch, limited]).toEqual([MISMATCH, LIMITED]);
    // A refused form's page keeps the fragment the form was sent to.
    for (const html of [mismatch, limited]) {
      const again = runPageScripts(html, '#/open', tabStorage(refusal));
      expect([again.held, again.form]).toEqual([{}, { action: '/sign-in#/open' }]);
    }
  },
);

test('the token page leaves its form alone for any other hash', async () => {
  const { send } = await publicApp();
  const html = await tokenPage(send);
  for (const hash of ['', '#/chart/abc']) {
    const visit = runPageScripts(html, hash);
    expect(visit.linkStatus.textContent).toBe('');
    expect([visit.held, visit.form, visit.opened]).toEqual([{}, { action: '/sign-in' }, []]);
  }
});

test('a new link restores the token form action and message after an empty link', async () => {
  const { send } = await publicApp();
  const tab = tabStorage();
  const visit = runPageScripts(await tokenPage(send), '#/open?spec=first', tab);
  expect(visit.linkStatus.textContent).toBe(LINK_MESSAGE);
  visit.changeHash('#/open');
  expect([visit.form.action, visit.linkStatus.textContent]).toEqual(['/sign-in#/open', '']);
  visit.changeHash('#/open?spec=second');
  expect([visit.form.action, visit.linkStatus.textContent, tab.items.get(HELD)]).toEqual([
    '/sign-in',
    LINK_MESSAGE,
    '#/open?spec=second',
  ]);
});
