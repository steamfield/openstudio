/** Checks that an accounts server stamps account writes and chart writes with its one clock. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { ClockConflictError, createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import {
  accountsDeps,
  addMember,
  type Browser,
  PASSWORD,
  setUp,
  signIn,
} from '../helpers/accounts';

// A minute behind the real time: realistic for Better Auth, which reads Date.now for its own
// session dates, and far enough from it that a write on the real clock shows.
const FIXED = Date.now() - 60_000;
const FIXED_ISO = new Date(FIXED).toISOString();

const deps = accountsDeps({ now: () => FIXED });
let ada: Browser;
let bea: Browser;
let cyId: string;
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  cyId = (await addMember(deps, { name: 'Cy', email: 'cy@example.org' })).id;
  ada = await signIn(deps, 'ada@example.org');
  bea = await signIn(deps, 'bea@example.org');
});
afterAll(() => deps.db.close());

const appOptions = {
  mode: 'accounts' as const,
  accounts: deps,
  site: deps.site,
  token: '',
  folder: '/charts',
  version: 'test',
  store: createMemoryStore(),
  assets: { embedded: new Map() },
  logger: createLogger('silent'),
};
const app = createApp(appOptions);

/** Sends a signed-in request to the accounts API; the body is JSON unless `type` says otherwise. */
function send(
  who: Browser,
  path: string,
  { method, body, type = 'application/json' }: { method: string; body: string; type?: string },
) {
  return app.request(`${deps.site.origin}/_studio/v1${path}`, {
    method,
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: who.cookie,
      'x-openstudio-token': who.csrf,
      'content-type': type,
      'if-match': '*',
    },
    body,
  });
}

/** The `updatedAt` of a member's user row and of their password credential. */
function stamps(userId: string) {
  return {
    user: deps.db
      .prepare<{ updatedAt: string }, [string]>('SELECT updatedAt FROM "user" WHERE id = ?')
      .get(userId)?.updatedAt,
    password: deps.db
      .prepare<{ updatedAt: string }, [string]>(
        `SELECT updatedAt FROM account WHERE userId = ? AND providerId = 'credential'`,
      )
      .get(userId)?.updatedAt,
  };
}

test("a role change, a rename and a password change stamp the accounts clock's time", async () => {
  // Better Auth created both members on the real clock.
  expect(stamps(cyId).user).not.toBe(FIXED_ISO);
  expect(stamps(bea.member.id)).not.toEqual({ user: FIXED_ISO, password: FIXED_ISO });

  const role = await send(ada, `/admin/members/${cyId}/role`, {
    method: 'PUT',
    body: '{"role":"admin"}',
  });
  const rename = await send(bea, '/me', { method: 'PUT', body: '{"name":"Bea Lind"}' });
  const password = await send(bea, '/me/password', {
    method: 'POST',
    body: JSON.stringify({ current: PASSWORD, next: 'a replacement password' }),
  });

  expect([role.status, rename.status, password.status]).toEqual([200, 200, 204]);
  expect([stamps(cyId).user, stamps(bea.member.id)]).toEqual([
    FIXED_ISO,
    { user: FIXED_ISO, password: FIXED_ISO },
  ]);
});

test("a chart write stamps the accounts clock's time", async () => {
  const response = await send(ada, '/charts/chart-1', {
    method: 'PUT',
    body: chartFixture().body,
    type: 'text/plain',
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ createdAt: FIXED, updatedAt: FIXED });
});

test('refuses a second clock in accounts mode', () => {
  expect(() => createApp({ ...appOptions, now: () => FIXED })).toThrow(ClockConflictError);
});
