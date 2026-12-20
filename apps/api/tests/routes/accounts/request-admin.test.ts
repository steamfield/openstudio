/**
 * The demo's admin request list and decisions through the real accounts app: the session guard,
 * CSRF, the admin check, validation and the first-decision-stands rule.
 */
import { afterEach, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { addRequest } from '../../../src/access-requests/store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, setUp, signIn } from '../../helpers/accounts';
import { success } from './fixture';

const opened: ReturnType<typeof accountsDeps>[] = [];
afterEach(() => {
  for (const deps of opened.splice(0)) deps.db.close();
});

/** Builds the demo's accounts app with Rae's request sent a minute before Sam's. */
async function demo(options: { demo?: boolean } = {}) {
  let time = 1_800_000_000_000;
  const deps = accountsDeps({ now: () => time });
  opened.push(deps);
  await setUp(deps);
  if (options.demo !== false) deps.site.editorPath = '/app/';
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: '',
    folder: '/desk',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const rae = { name: 'Rae', email: 'rae@example.org', organization: 'Ledger', note: 'Results' };
  const sam = { name: 'Sam', email: 'sam@example.org', organization: 'Post', note: 'Budgets' };
  addRequest(deps.db, rae, deps.clock);
  time += 60_000;
  addRequest(deps.db, sam, deps.clock);
  const ids = deps.db
    .prepare<{ id: string }>('SELECT id FROM access_request ORDER BY createdAt')
    .all()
    .map((row) => row.id);
  /** Calls the API, or its description, as a browser; `csrf: false` leaves out the CSRF header. */
  const call = async (
    path: string,
    init: { method?: string; email?: string | null; csrf?: boolean } = {},
  ) => {
    const { method = 'GET', email = 'ada@example.org', csrf = true } = init;
    const headers: Record<string, string> = {
      host: deps.site.host,
      origin: deps.site.origin,
      'x-request-id': 'request-admin',
    };
    if (email) {
      const browser = await signIn(deps, email);
      headers.cookie = browser.cookie;
      if (csrf) headers['x-openstudio-token'] = browser.csrf;
    }
    const url = path === '/openapi.json' ? path : `/_studio/v1${path}`;
    return app.request(deps.site.origin + url, { method, headers });
  };
  return { deps, ids, call, raeAt: time - 60_000, samAt: time };
}

/** The complete refusal envelope this file's requests get. */
async function refused(response: Response, status: number, code: string, message: string) {
  expect([response.status, await response.json()]).toEqual([
    status,
    { error: { code, message, requestId: 'request-admin' } },
  ]);
}

test('an admin lists pending requests oldest first, without decided ones', async () => {
  const f = await demo();
  const [rae, sam] = f.ids;
  await success(await f.call('/admin/access-requests'), 200, {
    requests: [
      {
        id: rae,
        name: 'Rae',
        email: 'rae@example.org',
        organization: 'Ledger',
        note: 'Results',
        createdAt: f.raeAt,
        status: 'pending',
      },
      {
        id: sam,
        name: 'Sam',
        email: 'sam@example.org',
        organization: 'Post',
        note: 'Budgets',
        createdAt: f.samAt,
        status: 'pending',
      },
    ],
  });
  await f.call(`/admin/access-requests/${rae}/decline`, { method: 'POST' });
  const after = await (await f.call('/admin/access-requests')).json();
  expect(after.requests.map((request: { id: string }) => request.id)).toEqual([sam]);
});

test.each([
  ['approve', 'approved'],
  ['decline', 'declined'],
])('%s records the decision and creates no invite', async (action, status) => {
  const f = await demo();
  const [rae] = f.ids;
  await success(await f.call(`/admin/access-requests/${rae}/${action}`, { method: 'POST' }), 200, {
    id: rae,
    status,
  });
  expect(
    f.deps.db
      .prepare('SELECT status, inviteId, decidedBy FROM access_request WHERE id = ?')
      .get(rae ?? ''),
  ).toEqual({ status, inviteId: null, decidedBy: expect.any(String) });
  expect(f.deps.db.prepare('SELECT * FROM link').all()).toEqual([]);
});

test('the first decision stands and a second one is refused', async () => {
  const f = await demo();
  const [rae] = f.ids;
  await f.call(`/admin/access-requests/${rae}/decline`, { method: 'POST' });
  await refused(
    await f.call(`/admin/access-requests/${rae}/approve`, { method: 'POST' }),
    409,
    'conflict',
    'This request was already decided.',
  );
  await refused(
    await f.call(`/admin/access-requests/${rae}/decline`, { method: 'POST' }),
    409,
    'conflict',
    'This request was already decided.',
  );
  expect(
    f.deps.db.prepare('SELECT status FROM access_request WHERE id = ?').get(rae ?? ''),
  ).toEqual({
    status: 'declined',
  });
});

test('an unknown request id is not found', async () => {
  const f = await demo();
  await refused(
    await f.call(`/admin/access-requests/${'0'.repeat(32)}/approve`, { method: 'POST' }),
    404,
    'not_found',
    'Resource not found.',
  );
});

test('a malformed request id and an unknown query key are invalid input', async () => {
  const f = await demo();
  const malformed = await f.call('/admin/access-requests/RAE/approve', { method: 'POST' });
  const query = await f.call('/admin/access-requests?status=all');
  expect([malformed.status, query.status]).toEqual([400, 400]);
  expect([(await malformed.json()).error.code, (await query.json()).error.code]).toEqual([
    'bad_request',
    'bad_request',
  ]);
});

test('a member who is not an admin can neither list nor decide requests', async () => {
  const f = await demo();
  await addMember(f.deps, { name: 'Dana', email: 'dana@example.org' });
  const [rae] = f.ids;
  await refused(
    await f.call('/admin/access-requests', { email: 'dana@example.org' }),
    403,
    'forbidden',
    'Your role does not allow this.',
  );
  await refused(
    await f.call(`/admin/access-requests/${rae}/approve`, {
      method: 'POST',
      email: 'dana@example.org',
    }),
    403,
    'forbidden',
    'Your role does not allow this.',
  );
  expect(
    f.deps.db.prepare("SELECT count(*) AS n FROM access_request WHERE status = 'pending'").get(),
  ).toEqual({ n: 2 });
});

test('a decision needs a session and its CSRF value', async () => {
  const f = await demo();
  const [rae] = f.ids;
  const signedOut = await f.call(`/admin/access-requests/${rae}/approve`, {
    method: 'POST',
    email: null,
  });
  const noCsrf = await f.call(`/admin/access-requests/${rae}/approve`, {
    method: 'POST',
    csrf: false,
  });
  expect([signedOut.status, (await signedOut.json()).error.code]).toEqual([401, 'signed_out']);
  await refused(noCsrf, 403, 'csrf', 'This page is out of date. Reload it and try again.');
  expect(
    f.deps.db.prepare("SELECT count(*) AS n FROM access_request WHERE status = 'pending'").get(),
  ).toEqual({ n: 2 });
});

test('an ordinary install has no request routes', async () => {
  const f = await demo({ demo: false });
  const replies = [
    await f.call('/admin/access-requests'),
    await f.call(`/admin/access-requests/${f.ids[0]}/approve`, { method: 'POST' }),
  ];
  expect(replies.map((reply) => reply.status)).toEqual([404, 404]);
});

test('the request routes appear in the demo API description', async () => {
  const f = await demo();
  const description = await (await f.call('/openapi.json')).json();
  const paths = Object.keys(description.paths).filter((path) => path.includes('access-requests'));
  expect(paths).toEqual([
    '/_studio/v1/admin/access-requests',
    '/_studio/v1/admin/access-requests/{id}/approve',
    '/_studio/v1/admin/access-requests/{id}/decline',
  ]);
});
