/** The CLI's optional editor cookie gate, exercised through a real listener. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { serverTagHtml } from '../../src/assets';
import { processHarness } from '../helpers/process';

const harness = processHarness();
afterEach(harness.cleanup);
const index = '<html><head></head><body>Editor</body></html>';
const denied =
  '<!doctype html><html lang="en"><title>OpenStudio</title><p>Open the link the terminal printed to use OpenStudio.</p></html>';
const resources = [
  ['/index.html', index],
  ['/assets/editor.js', 'console.log("editor");'],
  ['/assets/editor.css', 'body { color: black; }'],
  ['/assets/font.woff2', 'font bytes'],
  ['/embed/runtime.js', 'console.log("embed");'],
];
const chart = chartFixture('token-chart');

async function local(required = true) {
  const folder = await harness.temp();
  const assets = join(folder, 'assets');
  for (const [path, body] of resources) {
    const file = join(assets, path);
    await mkdir(resolve(file, '..'), { recursive: true });
    await writeFile(file, body);
  }
  const charts = join(folder, 'data');
  await mkdir(join(charts, 'charts'), { recursive: true });
  await writeFile(join(charts, 'charts/token-chart.studio.json'), chart.body);
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      resolve(import.meta.dirname, '../../src/main.ts'),
      'local',
      charts,
      '--port',
      String(port),
      '--no-open',
      ...(required ? ['--token'] : []),
    ],
    folder,
    { ...process.env, OPENSTUDIO_ASSETS: assets, OPENSTUDIO_FOLDER_LABEL: charts },
  );
  await running.ready;
  const { port } = running;
  const token = await readFile(join(charts, '.openstudio/token'), 'utf8');
  const origin = `http://127.0.0.1:${port}`;
  const html = index.replace(
    '</head>',
    `${serverTagHtml({ token, folder: charts, version: APP_VERSION })}</head>`,
  );
  return { origin, token, html, cookie: `openstudio_token_${port}=${token}`, port };
}

test('the token flag refuses missing and invalid credentials on the page and every asset', async () => {
  const { origin, token, port } = await local();
  for (const path of ['/', ...resources.map(([path]) => path)]) {
    for (const [query, headers] of [
      ['', {}],
      ['?token=', {}],
      ['?token=wrong', {}],
      ['?token=%E0%A4%A', {}],
      ['', { cookie: `openstudio_token_${port}=wrong` }],
      ['', { cookie: `openstudio_token_${port}=%E0%A4%A` }],
      ['', { 'x-openstudio-token': token }],
    ] satisfies [string, Record<string, string>][]) {
      const response = await fetch(`${origin}${path}${query}`, { headers, redirect: 'manual' });
      expect([
        response.status,
        response.headers.get('content-type'),
        response.headers.get('cache-control'),
        response.headers.get('set-cookie'),
        response.headers.get('location'),
        await response.text(),
      ]).toEqual([401, 'text/html; charset=UTF-8', 'no-store', null, null, denied]);
    }
  }
  const head = await fetch(`${origin}/assets/editor.js`, { method: 'HEAD' });
  expect([head.status, await head.text()]).toEqual([401, '']);
});

test('the token link sets a private lax cookie and redirects to the same path without its query', async () => {
  const { origin, token, cookie, html } = await local();
  for (const path of ['/', '/assets/editor.js', '/nested/editor']) {
    const response = await fetch(`${origin}${path}?token=${token}&extra=removed`, {
      redirect: 'manual',
    });
    expect([
      response.status,
      response.headers.get('set-cookie'),
      response.headers.get('location'),
      response.headers.get('cache-control'),
      await response.text(),
    ]).toEqual([
      303,
      `${cookie}; Path=/; HttpOnly; SameSite=Lax`,
      `${origin}${path}`,
      'no-store',
      '',
    ]);
    const opened = await fetch(`${origin}${path}`, { headers: { cookie } });
    expect([opened.status, opened.headers.get('set-cookie'), await opened.text()]).toEqual([
      200,
      null,
      path === '/assets/editor.js' ? resources[1][1] : html,
    ]);
  }
  for (const [path, body] of resources) {
    const response = await fetch(`${origin}${path}`, { headers: { cookie } });
    expect([response.status, response.headers.get('cache-control'), await response.text()]).toEqual(
      [200, 'no-store', path === '/index.html' ? html : body],
    );
  }
  const wrongLink = await fetch(`${origin}/?token=wrong`, { headers: { cookie } });
  expect([wrongLink.status, await wrongLink.text()]).toEqual([401, denied]);
});

test('the token flag leaves health open and keeps the API header check independent of cookies', async () => {
  const { origin, token, cookie } = await local();
  const health = await fetch(`${origin}/_studio/v1/health`);
  expect([health.status, health.headers.get('set-cookie'), await health.json()]).toEqual([
    200,
    null,
    { version: APP_VERSION, folder: expect.stringMatching(/\/data$/), build: 'source' },
  ]);
  for (const suffix of ['', `?token=${token}`]) {
    const response = await fetch(`${origin}/_studio/v1/charts${suffix}`, { headers: { cookie } });
    expect([response.status, response.headers.get('set-cookie'), await response.text()]).toEqual([
      403,
      null,
      '',
    ]);
  }
  const response = await fetch(`${origin}/_studio/v1/charts`, {
    headers: { 'x-openstudio-token': token },
  });
  const listed = await response.json();
  expect([response.status, response.headers.get('set-cookie'), listed]).toEqual([
    200,
    null,
    {
      charts: [
        {
          ...deriveMeta('token-chart', chart.body, null, 0),
          createdAt: expect.any(Number),
          updatedAt: expect.any(Number),
          revision: 1,
        },
      ],
      misnamed: [],
    },
  ]);
});

test('without the token flag the editor and assets still open directly', async () => {
  const { origin, html, token } = await local(false);
  for (const [path, body] of [['/', html], ...resources]) {
    for (const query of ['', `?token=${token}`]) {
      const response = await fetch(`${origin}${path}${query}`, { redirect: 'manual' });
      expect([
        response.status,
        response.headers.get('set-cookie'),
        response.headers.get('location'),
        await response.text(),
      ]).toEqual([200, null, null, path === '/index.html' ? html : body]);
    }
  }
});

test('a token from a different folder cannot open the editor through a link or cookie', async () => {
  const current = await local();
  const other = await local();
  for (const [path, headers] of [
    [`/?token=${other.token}`, {}],
    ['/', { cookie: `openstudio_token_${current.port}=${other.token}` }],
  ] satisfies [string, Record<string, string>][]) {
    const response = await fetch(`${current.origin}${path}`, { headers, redirect: 'manual' });
    expect([response.status, response.headers.get('set-cookie'), await response.text()]).toEqual([
      401,
      null,
      denied,
    ]);
  }
});

test('two token servers on different ports keep both session cookies working', async () => {
  const first = await local();
  const second = await local();
  const cookies = new Map<string, string>();
  for (const server of [first, second]) {
    const existingCookies = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    const link = await fetch(`${server.origin}/?token=${server.token}`, {
      headers: { cookie: existingCookies },
      redirect: 'manual',
    });
    const header = link.headers.get('set-cookie');
    expect([link.status, header, link.headers.get('location'), await link.text()]).toEqual([
      303,
      `${server.cookie}; Path=/; HttpOnly; SameSite=Lax`,
      `${server.origin}/`,
      '',
    ]);
    if (!header) throw new Error('The token link did not set its session cookie.');
    const pair = header.split(';')[0];
    const equals = pair.indexOf('=');
    cookies.set(pair.slice(0, equals), pair.slice(equals + 1));
    const cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    for (const opened of server === first ? [first] : [first, second]) {
      const response = await fetch(opened.origin, { headers: { cookie } });
      expect([response.status, await response.text()]).toEqual([200, opened.html]);
    }
  }
  const response = await fetch(first.origin, { headers: { cookie: second.cookie } });
  expect([response.status, await response.text()]).toEqual([401, denied]);
});
