/** Exercises accounts authentication through the assembled app and real session services. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createAgentToken, revokeAgentToken } from '../../../src/accounts/agent-tokens';
import { sessionCookieName } from '../../../src/accounts/auth';
import { createApp } from '../../../src/app';
import { ErrorEnvelope, errorTable } from '../../../src/errors';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';

let currentTime = Date.now() - 301_000;
const deps = accountsDeps({ now: () => currentTime });
currentTime = Date.now();
const records: Record<string, unknown>[] = [];
const callbacks = ['/opendata-callback.html', '/openrouter-callback.html'];
const assets = new Map(
  ['/index.html', ...callbacks].map((path) => [
    path,
    new TextEncoder().encode(`<head></head>${path}`),
  ]),
);
const app = createApp({
  mode: 'accounts',
  accounts: deps,
  site: deps.site,
  token: 'old-shared-token',
  folder: '/charts',
  version: 'test',
  store: createMemoryStore(),
  assets: { embedded: assets },
  logger: createLogger('info', {
    write: (line: string) => {
      records.push(JSON.parse(line));
    },
  }),
  mcp: { origin: deps.site.origin, newId: () => 'chart-new', render: null },
});
let browser: Browser;
beforeAll(async () => {
  for (const path of callbacks) {
    const response = await request(path);
    expect([response.status, response.headers.get('location')]).toEqual([303, '/setup']);
  }
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  browser = await signIn(deps, 'bea@example.org');
});
afterAll(() => deps.db.close());

/** Sends a request with the public transport headers and a deterministic request id. */
function request(path: string, init: RequestInit = {}) {
  const headers = new Headers({
    host: deps.site.host,
    origin: deps.site.origin,
    'x-request-id': 'guard-test',
  });
  new Headers(init.headers).forEach((value, key) => {
    headers.set(key, value);
  });
  return app.request(`${deps.site.origin}${path}`, { ...init, headers });
}

/** Checks the complete typed refusal, including its safe sentence and request id. */
async function refusal(response: Response, code: 'signed_out' | 'csrf') {
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    errorTable[code].status,
    { error: { code, message: errorTable[code].message, requestId: 'guard-test' } },
  ]);
}

test.each([
  ['no cookie', {}],
  ['garbage cookie', { cookie: '__Host-openstudio_session=garbage' }],
  ['old shared token', { 'x-openstudio-token': 'old-shared-token' }],
])('%s on the charts API is signed out', async (_label, headers) => {
  await refusal(await request('/_studio/v1/charts', { headers }), 'signed_out');
});

test('two session cookies are refused even when both are valid', async () => {
  const cookie = `${browser.cookie}; ${sessionCookieName(true)}=${browser.cookie.split(';')[0]?.split('=')[1]}`;
  await refusal(await request('/_studio/v1/charts', { headers: { cookie } }), 'signed_out');
});

test('expired session is signed out', async () => {
  const expired = await signIn(deps, browser.member.email);
  deps.db
    .prepare('UPDATE session SET expiresAt = ? WHERE id = ?')
    .run(new Date(0).toISOString(), expired.sessionId);
  await refusal(
    await request('/_studio/v1/charts', {
      headers: { cookie: expired.cookie.split('; ')[0] ?? '' },
    }),
    'signed_out',
  );
});

test.each([
  ['stale', 'x'.repeat(43)],
  ['missing', undefined],
  ['different length', 'short'],
])('%s CSRF on PUT is refused and logged', async (_label, token) => {
  const headers = new Headers({ cookie: browser.cookie });
  if (token !== undefined) headers.set('x-openstudio-token', token);
  await refusal(await request('/_studio/v1/presence', { method: 'PUT', headers }), 'csrf');
  expect(records.filter((r) => r.msg === 'request' && r.status === 403).at(-1)).toEqual({
    level: 'info',
    time: expect.any(String),
    msg: 'request',
    requestId: 'guard-test',
    method: 'PUT',
    route: '(unmatched)',
    status: 403,
    code: 'csrf',
    durationMs: expect.any(Number),
  });
});

test('DELETE also requires CSRF', async () => {
  await refusal(
    await request('/_studio/v1/charts/chart-1?at=1000', {
      method: 'DELETE',
      headers: { cookie: browser.cookie },
    }),
    'csrf',
  );
});

test.each(['GET', 'HEAD'])('%s without CSRF reads the library', async (method) => {
  const response = await request('/_studio/v1/charts', {
    method,
    headers: { cookie: browser.cookie },
  });
  const body = method === 'HEAD' ? await response.text() : await response.json();
  expect([response.status, body]).toEqual([
    200,
    method === 'HEAD' ? '' : { charts: [], misnamed: [] },
  ]);
});

test('wrong Origin on PUT is the existing empty 403', async () => {
  const response = await request('/_studio/v1/presence', {
    method: 'PUT',
    headers: {
      origin: 'https://evil.example',
      'x-openstudio-token': browser.csrf,
    },
  });
  expect([response.status, await response.text()]).toEqual([403, '']);
});

test('foreign Host retains the existing 421 response', async () => {
  const response = await request('/_studio/v1/charts', { headers: { host: 'evil.example' } });
  expect([response.status, await response.text()]).toEqual([
    421,
    '<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for https://studio.example.org, and the request asked for evil.example.</p></html>',
  ]);
});

test('a member passes the guard and the admin route refuses them with forbidden', async () => {
  const response = await request('/_studio/v1/admin/members', {
    headers: { cookie: browser.cookie },
  });
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    403,
    {
      error: {
        code: 'forbidden',
        message: 'Your role does not allow this.',
        requestId: 'guard-test',
      },
    },
  ]);
});

test.each([
  'missing',
  'bad',
  'expired',
  'revoked',
  'other scheme',
  'session cookie',
  'shared bearer',
])('MCP refuses %s credentials', async (kind) => {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (kind === 'bad') headers.set('authorization', 'Bearer wrong');
  if (kind === 'other scheme') headers.set('authorization', 'Basic nonsense');
  if (kind === 'session cookie') headers.set('cookie', browser.cookie);
  if (kind === 'shared bearer') headers.set('authorization', 'Bearer old-shared-token');
  if (kind === 'expired' || kind === 'revoked') {
    const issued = createAgentToken(
      deps.db,
      { userId: browser.member.id, name: kind, expiresAt: kind === 'expired' ? 1 : null },
      deps.clock,
    );
    if (kind === 'revoked')
      expect(revokeAgentToken(deps.db, browser.member.id, issued.info.id)).toBe(true);
    headers.set('authorization', `Bearer ${issued.token}`);
  }
  const response = await request('/mcp', { method: 'POST', headers, body: '{}' });
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    401,
    {
      error: {
        code: 'signed_out',
        message:
          'Check the bearer token in your MCP client. You can create a new one under Agent tokens in OpenStudio.',
        requestId: 'guard-test',
      },
    },
  ]);
});

test('MCP with a valid agent bearer runs tools/list', async () => {
  const issued = createAgentToken(
    deps.db,
    { userId: browser.member.id, name: 'agent', expiresAt: null },
    deps.clock,
  );
  const response = await request('/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${issued.token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  const body = await response.json();
  expect([
    response.status,
    body.jsonrpc,
    body.id,
    body.result.tools.map((tool: { name: string }) => tool.name),
  ]).toEqual([
    200,
    '2.0',
    1,
    [
      'list_chart_types',
      'list_charts',
      'read_chart',
      'create_chart',
      'change_chart',
      'duplicate_chart',
      'replace_data',
      'list_operations',
      'compute_rows',
      'check_chart',
      'render_chart',
      'list_projects',
      'create_project',
      'update_project',
      'delete_project',
      'move_charts',
    ],
  ]);
});

test('repeated bad API tokens never lock an address out', async () => {
  for (let i = 0; i < 12; i++)
    await refusal(
      await request('/_studio/v1/charts', { headers: { 'x-openstudio-token': 'bad' } }),
      'signed_out',
    );
  const response = await request('/_studio/v1/charts', { headers: { cookie: browser.cookie } });
  expect([response.status, await response.json()]).toEqual([200, { charts: [], misnamed: [] }]);
});

test.each(['signed-in POST without Content-Length', 'agent GET on an MCP miss'])(
  '%s returns the 404 envelope without an error log',
  async (kind) => {
    const headers = new Headers();
    let path = '/charts/x';
    let method = 'POST';
    if (kind === 'signed-in POST without Content-Length') headers.set('cookie', browser.cookie);
    else {
      const issued = createAgentToken(
        deps.db,
        { userId: browser.member.id, name: 'miss', expiresAt: null },
        deps.clock,
      );
      headers.set('authorization', `Bearer ${issued.token}`);
      path = '/mcp/x';
      method = 'GET';
    }
    const start = records.length;
    const response = await request(path, {
      method,
      headers,
      ...(method === 'POST' ? { body: 'body with no length header' } : {}),
    });
    expect([
      response.status,
      ErrorEnvelope.parse(await response.json()),
      records.slice(start).filter((record) => record.level === 'error'),
    ]).toEqual([
      404,
      { error: { code: 'not_found', message: 'Resource not found.', requestId: 'guard-test' } },
      [],
    ]);
  },
);

test.each(callbacks)(
  'signed-out access to %s requires an exact GET and returns no workspace settings',
  async (path) => {
    const page = await request(path);
    expect([page.status, page.headers.getSetCookie(), await page.text()]).toEqual([
      200,
      [],
      `<head></head>${path}`,
    ]);
    for (const [method, url] of [
      ['POST', path],
      ['HEAD', path],
      ['GET', `/nested${path}`],
      ['GET', path.replace('o', '%6f')],
      ['GET', `${path}.bak`],
      ['GET', '/index.html'],
      ['GET', '/assets/script.js'],
    ] as const) {
      const response = await request(url, { method });
      expect([method, url, response.status, response.headers.get('location')]).toEqual([
        method,
        url,
        303,
        '/sign-in',
      ]);
    }
  },
);
