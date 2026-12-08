/** Verifies member stream revocation and private agent open events through createApp. */
import { afterEach, expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ChartEvent, readChartEvents } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAgentToken } from '../../src/accounts/agent-tokens';
import type { AccountsDeps } from '../../src/accounts/deps';
import { removeMember } from '../../src/accounts/users';
import { type AppOptions, createApp } from '../../src/app';
import { ErrorEnvelope } from '../../src/errors';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import * as adminModule from '../../src/routes/admin';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../helpers/accounts';
import { until } from '../helpers/until';

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** Builds accounts mode with a real event-emitting file store and two signed-in members. */
async function fixture(hold?: { ready(): void; wait: Promise<void> }) {
  let time = Date.now() - 301_000;
  const deps = accountsDeps({ now: () => time });
  time = Date.now();
  cleanup.push(() => deps.db.close());
  const folder = await mkdtemp(join(tmpdir(), 'accounts-events-'));
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  const store = await createFileStore(folder, { now: deps.clock.now });
  cleanup.push(() => store.close());
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const ada = await signIn(deps, 'ada@example.org');
  const bea = await signIn(deps, 'bea@example.org');
  if (hold) {
    const resolve = deps.sessions.resolve.bind(deps.sessions);
    deps.sessions = {
      ...deps.sessions,
      async resolve(headers) {
        const session = await resolve(headers);
        hold.ready();
        await hold.wait;
        return session;
      },
    };
  }
  const options: AppOptions = {
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder,
    version: 'test',
    store,
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
    mcp: {
      origin: deps.site.origin,
      now: deps.clock.now,
      newId: () => 'agent-chart',
      render: null,
    },
  };
  const build = () => {
    const shutdown = new AbortController();
    let accounts: AccountsDeps | undefined;
    const original = adminModule.adminRoutes;
    // The route is a scaffold; capture its real dependencies without adding a production hook.
    const mounted = spyOn(adminModule, 'adminRoutes').mockImplementation((derived) => {
      accounts = derived;
      return original(derived);
    });
    let app: ReturnType<typeof createApp>;
    try {
      app = createApp({ ...options, events: { signal: shutdown.signal } });
    } finally {
      mounted.mockRestore();
    }
    if (!accounts) throw new Error('The admin route scaffold was not mounted');
    cleanup.push(() => shutdown.abort());
    return { app, accounts, shutdown };
  };
  const first = build();
  const { app, accounts, shutdown } = first;
  const request = (path: string, browser: Browser, init: RequestInit = {}) => {
    const headers = new Headers({
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
      'x-request-id': 'events-test',
    });
    new Headers(init.headers).forEach((value, key) => {
      headers.set(key, value);
    });
    return app.request(`${deps.site.origin}${path}`, { ...init, headers });
  };
  const connect = async (browser: Browser) => {
    const response = await request('/_studio/v1/events', browser);
    expect([response.status, response.headers.get('content-type')]).toEqual([
      200,
      'text/event-stream',
    ]);
    if (!response.body) throw new Error('Missing events stream body');
    const events: ChartEvent[] = [];
    let ended = false;
    const done = readChartEvents(response.body, (event) => {
      events.push(event);
    }).then(() => {
      ended = true;
    });
    cleanup.push(() => done);
    return { events, done, ended: () => ended };
  };
  // Abort before waiting for readers during cleanup, including when an assertion fails.
  return { deps, accounts, ada, bea, store, shutdown, request, connect, build };
}

test('removing a member ends all their streams and keeps another member stream open', async () => {
  const f = await fixture();
  const removed = await f.connect(f.bea);
  const second = await f.connect(await signIn(f.deps, f.bea.member.email));
  const survivor = await f.connect(f.ada);
  cleanup.push(() => f.shutdown.abort());
  removeMember(f.deps.db, f.bea.member.id, f.accounts.sessions.accessChanged);
  await f.store.put(chartFixture('marker'));
  await until(
    'stream closure or marker delivery',
    () =>
      (removed.ended() || removed.events.length > 0) &&
      (second.ended() || second.events.length > 0) &&
      survivor.events.length > 0,
  );
  expect([
    removed.ended(),
    second.ended(),
    removed.events,
    second.events,
    survivor.events,
    survivor.ended(),
  ]).toEqual([true, true, [], [], [{ id: 'marker', revision: 1 }], false]);
  const response = await f.request('/_studio/v1/charts', f.bea);
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    401,
    {
      error: {
        code: 'signed_out',
        message: 'Signed out. Sign in again to save.',
        requestId: 'events-test',
      },
    },
  ]);
});

test('an agent opens a chart only in its member streams even with the same tab id', async () => {
  const f = await fixture();
  const owner = await f.connect(f.ada);
  const other = await f.connect(f.bea);
  cleanup.push(() => f.shutdown.abort());
  for (const browser of [f.ada, f.bea]) {
    const response = await f.request('/_studio/v1/presence', browser, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tab: 'same-tab', chart: null, visible: true }),
    });
    expect([response.status, await response.text()]).toEqual([204, '']);
  }
  const issued = createAgentToken(
    f.deps.db,
    { userId: f.ada.member.id, name: 'agent', expiresAt: null },
    f.deps.clock,
  );
  // create_chart is the current public tool that requests an editor open.
  const response = await f.request('/mcp', f.ada, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${issued.token}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'create_chart',
        arguments: { csv: 'year,value\n2023,10\n2024,20', image: false },
      },
    }),
  });
  const result = await response.json();
  expect([response.status, result.jsonrpc, result.id, result.result.isError]).toEqual([
    200,
    '2.0',
    1,
    undefined,
  ]);
  await f.store.put(chartFixture('marker'));
  await until(
    'both streams to receive marker',
    () =>
      owner.events.some((event) => event.id === 'marker') &&
      other.events.some((event) => event.id === 'marker'),
  );
  expect([owner.events, other.events]).toEqual([
    [
      { id: 'agent-chart', revision: 1 },
      { type: 'open', id: 'agent-chart', tab: 'same-tab' },
      { id: 'marker', revision: 1 },
    ],
    [
      { id: 'agent-chart', revision: 1 },
      { id: 'marker', revision: 1 },
    ],
  ]);
});

test('two apps keep caller sessions and their stream revocations independent', async () => {
  const f = await fixture();
  const first = await f.connect(f.bea);
  const second = f.build();
  const response = await second.app.request(`${f.deps.site.origin}/_studio/v1/events`, {
    headers: { host: f.deps.site.host, cookie: f.bea.cookie },
  });
  expect(response.status).toBe(200);
  if (!response.body) throw new Error('Missing second app stream');
  const events: ChartEvent[] = [];
  let ended = false;
  const done = readChartEvents(response.body, (event) => {
    events.push(event);
  }).then(() => {
    ended = true;
  });
  cleanup.push(() => done);
  cleanup.push(() => {
    second.shutdown.abort();
    f.shutdown.abort();
  });
  f.deps.sessions.accessChanged(f.bea.member.id);
  await f.store.put(chartFixture('before-removal'));
  await until(
    'caller access notification or marker',
    () => (first.ended() || first.events.length > 0) && (ended || events.length > 0),
  );
  expect([first.ended(), first.events, ended, events]).toEqual([
    false,
    [{ id: 'before-removal', revision: 1 }],
    false,
    [{ id: 'before-removal', revision: 1 }],
  ]);
  removeMember(f.deps.db, f.bea.member.id, f.accounts.sessions.accessChanged);
  await f.store.put(chartFixture('after-removal'));
  await until(
    'isolated revocation or marker',
    () => (first.ended() || first.events.length > 1) && (ended || events.length > 1),
  );
  expect([first.ended(), first.events, ended, events]).toEqual([
    true,
    [{ id: 'before-removal', revision: 1 }],
    false,
    [
      { id: 'before-removal', revision: 1 },
      { id: 'after-removal', revision: 1 },
    ],
  ]);
});

test('revocation between session resolution and stream registration ends the stream', async () => {
  const ready = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const f = await fixture({ ready: () => ready.resolve(), wait: release.promise });
  cleanup.push(() => {
    release.resolve();
    f.shutdown.abort();
  });
  const connecting = f.connect(f.bea);
  await ready.promise;
  removeMember(f.deps.db, f.bea.member.id, f.accounts.sessions.accessChanged);
  release.resolve();
  const stream = await connecting;
  cleanup.push(() => f.shutdown.abort());
  await f.store.put(chartFixture('race-marker'));
  await until(
    'revoked request closure or marker',
    () => stream.ended() || stream.events.length > 0,
  );
  expect([stream.ended(), stream.events]).toEqual([true, []]);
});
