/** Checks that an accounts server stamps account, chart and theme writes with its one clock. */
import { afterAll, beforeAll, expect, onTestFinished, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serializeProject } from '@openstudio/core/project';
import { chartFixture as generatedChart } from '@openstudio/core/test/generate/charts';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAgentToken } from '../../src/accounts/agent-tokens';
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
import { ENVELOPE } from '../helpers/mcp-client';
import { tempFolder } from '../helpers/temp-folder';
import { record } from '../theme-store/fixtures';

// Fixed independently of Better Auth's own system-clock member and session dates.
const FIXED = Date.parse('2026-01-02T03:04:05Z');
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
  const folder = tempFolder('openstudio-clock-');
  const store = await openLocalStore(folder, {
    logger: createLogger('silent'),
    now: deps.clock.now,
    db: deps.db,
  });
  onTestFinished(async () => {
    await store.close();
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
  const folder = tempFolder('openstudio-clock-themes-');
  const themes = await openAccountsThemeStore(folder, deps, createLogger('silent'));
  onTestFinished(async () => {
    await themes.close();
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

test.each(['create_chart', 'duplicate_chart', 'change_chart', 'replace_data'] as const)(
  '%s writes with the accounts clock through the app MCP endpoint',
  async (name) => {
    const generated = generatedChart('column', { title: 'Clock chart', rows: 3, refine: 0 });
    const store = createMemoryStore();
    if (name !== 'create_chart')
      await store.put({
        meta: { ...recordFor(generated.project, null, 100), id: 'chart-clock' },
        body: serializeProject(generated.project),
      });
    const target = createApp({
      ...appOptions,
      store,
      mcp: {
        origin: deps.site.origin,
        newId: () => (name === 'duplicate_chart' ? 'chart-alternate' : 'chart-clock'),
        render: null,
      },
    });
    const { token } = createAgentToken(
      deps.db,
      {
        userId: ada.member.id,
        name: 'Clock agent',
        expiresAt: null,
      },
      deps.clock,
    );
    const args = {
      create_chart: { csv: generated.table.csv, image: false },
      duplicate_chart: { id: 'chart-clock', revision: 1, image: false },
      replace_data: { id: 'chart-clock', csv: generated.table.csv, image: false },
      change_chart: {
        id: 'chart-clock',
        operations: [{ name: 'document.rename', input: { title: 'Clock edited' } }],
        image: false,
      },
    }[name];
    const response = await target.request(`${deps.site.origin}/mcp`, {
      method: 'POST',
      headers: {
        host: deps.site.host,
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': name,
        'Mcp-Protocol-Version': '2026-07-28',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args, _meta: ENVELOPE },
      }),
    });
    const created = name === 'create_chart' || name === 'duplicate_chart';
    const saved = await store.getMeta(
      name === 'duplicate_chart' ? 'chart-alternate' : 'chart-clock',
    );
    expect({
      status: response.status,
      result: (await response.json()).result.isError,
      createdAt: saved?.createdAt,
      updatedAt: saved?.updatedAt,
      revision: saved?.revision,
    }).toEqual({
      status: 200,
      result: undefined,
      createdAt: created ? FIXED : 100,
      updatedAt: FIXED,
      revision: created ? 1 : 2,
    });
  },
);
