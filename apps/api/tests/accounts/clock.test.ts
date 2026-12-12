/** Checks that an accounts server stamps account, chart and theme writes with its one clock. */
import { afterAll, beforeAll, expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { ClockConflictError, createApp } from '../../src/app';
import { openAccountsThemeStore, openLocalStore } from '../../src/local-store';
import { createLogger } from '../../src/logging';
import {
  accountsDeps,
  addMember,
  type Browser,
  PASSWORD,
  setUp,
  signIn,
} from '../helpers/accounts';
import { record } from '../theme-store/fixtures';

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
  {
    method,
    body,
    type = 'application/json',
    app: target = app,
  }: { method: string; body: string; type?: string; app?: typeof app },
) {
  return target.request(`${deps.site.origin}/_studio/v1${path}`, {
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

test("a chart write to the folder store stamps the accounts clock's time", async () => {
  // Production's chart store: the folder's file store, opened as main.ts opens it with the accounts
  // and their database, which accounts mode wraps in the attributed store for each member.
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-clock-'));
  const store = await openLocalStore(folder, {
    logger: createLogger('silent'),
    accounts: () => deps,
    db: deps.db,
  });
  onTestFinished(async () => {
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  const folderApp = createApp({ ...appOptions, store });
  const response = await send(ada, '/charts/chart-1', {
    method: 'PUT',
    body: chartFixture().body,
    type: 'text/plain',
    app: folderApp,
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ createdAt: FIXED, updatedAt: FIXED });
});

test("a theme write to the folder's theme store stamps the accounts clock's time", async () => {
  // Opened as main.ts opens it in accounts mode. A theme's stored time is the store's own stamp:
  // the client sends updatedAt, and the index records when the body was written.
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-clock-themes-'));
  const themes = await openAccountsThemeStore(folder, deps, createLogger('silent'));
  onTestFinished(async () => {
    await themes.close();
    await rm(folder, { recursive: true, force: true });
  });
  const themeApp = createApp({ ...appOptions, themes });
  // A create sends If-None-Match, so this skips send()'s If-Match wildcard, which themes refuse.
  const response = await themeApp.request(`${deps.site.origin}/_studio/v1/themes/herald`, {
    method: 'PUT',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: ada.cookie,
      'x-openstudio-token': ada.csrf,
      'content-type': 'application/json',
      'if-none-match': '*',
    },
    body: JSON.stringify({ body: record().body, updatedAt: 100 }),
  });
  expect(response.status).toBe(200);
  expect(JSON.parse(await readFile(join(folder, '.openstudio/themes.json'), 'utf8'))).toEqual({
    version: 1,
    themes: { herald: { revision: 1, updatedAt: 100, storedAt: FIXED } },
    assets: {},
  });
});

test('refuses a second clock in accounts mode', () => {
  expect(() => createApp({ ...appOptions, now: () => FIXED })).toThrow(ClockConflictError);
});
