/** Shared sites, pages, apps and request helpers for the public mode tests. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../src/app';
import { serverTagHtml } from '../../src/assets';
import { createLogger } from '../../src/logging';
import type { Site } from '../../src/public-url';
import type { LogRecord } from '../helpers/app';
import { HOLD_LINK } from '../pages/fixtures';

export const TOKEN = 'k'.repeat(40);

export const HOST = 'charts.localtest.me';

export const ORIGIN = `https://${HOST}`;

export const PROXY = '172.18.0.2';

export const CLIENT = '203.0.113.5';

export const SECURE: Site = { origin: ORIGIN, host: HOST, secure: true, trustProxy: false };

export const COOKIE = `__Host-openstudio_token=${TOKEN}`;

export const SET_COOKIE = `${COOKIE}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`;

export const INDEX = readFileSync(
  resolve(import.meta.dirname, '../fixtures/assets/index.html'),
  'utf8',
);

export const EDITOR = INDEX.replace(
  '</head>',
  `${serverTagHtml({ token: TOKEN, folder: '/tmp/example', version: 'test' })}</head>`,
);

export const MINUTE = 60_000;

/** Keeps a chart link in the tab, or has the form end at an empty link when it can't. */
const TOKEN_SCRIPT = `<script>${HOLD_LINK}
function keepLink() {
  const { hash } = location;
  const form = document.querySelector('form');
  if (hash === '#/open') form.action = '/sign-in#/open';
  if (hash.startsWith('#/open?')) form.action = holdLink(hash) ? '/sign-in' : '/sign-in#/open';
  showLinkMessage(!form.action.endsWith('#/open'));
}
keepLink();
addEventListener('hashchange', keepLink);</script>`;

export const page = (message = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to OpenStudio</title></head><body><main><h1>Sign in to OpenStudio</h1><p id="link-status" aria-live="polite"></p>${message}<form method="post" action="/sign-in"><label for="token">Token</label><input id="token" name="token" type="password" autocomplete="current-password" aria-describedby="link-status" required autofocus><button type="submit">Sign in</button></form><p>Ask the person who runs this server for the token.</p></main>${TOKEN_SCRIPT}</body></html>`;

export const SIGN_IN = page();

export const MISMATCH = page(`<p role="alert">That token doesn't match.</p>`);

export const LIMITED = page(
  '<p role="alert">Too many wrong tokens. Wait a minute and try again.</p>',
);

export const wrongHost = (host: string) =>
  `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${ORIGIN}, and the request asked for ${host}.</p></html>`;

export const chart = chartFixture('public-chart');

export async function publicApp(site: Site | null = SECURE) {
  let clock = 1_000;
  const records: LogRecord[] = [];
  const logger = createLogger('debug', {
    write: (line: string) => {
      records.push(JSON.parse(line) as LogRecord);
    },
  });
  const store = createMemoryStore();
  await store.put(chart);
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: TOKEN,
    requireEditorToken: true,
    version: 'test',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store,
    logger,
    now: () => clock,
    // A loopback origin on purpose: in public mode the site's origin wins.
    mcp: {
      origin: 'http://127.0.0.1:6170',
      newId: () => 'new-chart',
      render: null,
    },
    ...(site ? { site } : {}),
  });
  const send = (
    path: string,
    init: RequestInit & { headers?: Record<string, string> } = {},
    address = CLIENT,
  ) =>
    app.fetch(
      new Request(`http://internal:6170${path}`, {
        ...init,
        headers: { host: site?.host ?? HOST, ...init.headers },
      }),
      { remoteAddress: address },
    );
  return {
    send,
    records,
    store,
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

export const signIn = (token: string, headers: Record<string, string> = { origin: ORIGIN }) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams({ token }).toString(),
});

export const mcpCall = (headers: Record<string, string>, name = 'list_charts', args = {}) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    ...headers,
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  }),
});

export const presence = (headers: Record<string, string>) => ({
  method: 'PUT',
  headers: { 'content-type': 'application/json', 'x-openstudio-token': TOKEN, ...headers },
  body: JSON.stringify({ tab: 'tab-1', chart: null, visible: true }),
});

export async function summary(response: Response) {
  return [
    response.status,
    response.headers.get('location'),
    response.headers.get('set-cookie'),
    await response.text(),
  ];
}

export const SITE: Site = {
  origin: 'https://charts.localtest.me',
  host: 'charts.localtest.me',
  secure: true,
  trustProxy: true,
};

export const CLEARED =
  '__Host-openstudio_token=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax';

export function fixture() {
  let clock = 0;
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: TOKEN,
    version: 'test',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store: createMemoryStore(),
    logger: createLogger('silent'),
    now: () => clock,
    site: SITE,
    mcp: {
      origin: 'http://internal:6170',
      render: null,
      newId: () => 'new-chart',
    },
  });
  return {
    send(
      path: string,
      headers: Record<string, string> = {},
      init: RequestInit = {},
      address = 'socket',
    ) {
      return app.fetch(
        new Request(`http://internal:6170${path}`, {
          ...init,
          headers: { host: SITE.host, ...headers },
        }),
        { remoteAddress: address },
      );
    },
    missingHost: () => app.fetch(new Request('http://internal/')),
    tick: (milliseconds: number) => {
      clock += milliseconds;
    },
  };
}

export async function response(response: Response) {
  return [
    response.status,
    response.headers.get('set-cookie'),
    response.headers.get('referrer-policy'),
    response.headers.get('cache-control'),
    await response.text(),
  ];
}

export const wrong = (attempt: number) => `/?token=wrong-${attempt}`;
