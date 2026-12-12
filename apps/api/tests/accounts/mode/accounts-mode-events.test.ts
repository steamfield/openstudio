/** Verifies member stream revocation and private agent open events through createApp. */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ChartEvent, readChartEvents } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAgentToken } from '../../../src/accounts/agent-tokens';
import { createReset } from '../../../src/accounts/links';
import { type AppOptions, createApp } from '../../../src/app';
import { ErrorEnvelope } from '../../../src/errors';
import { createFileStore } from '../../../src/file-store/file-store';
import { createLogger } from '../../../src/logging';
import {
  accountsDeps,
  addMember,
  type Browser,
  PASSWORD,
  setUp,
  signIn,
} from '../../helpers/accounts';
import { until } from '../../helpers/until';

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
    let held = false;
    deps.sessions = {
      ...deps.sessions,
      // Only the first check waits: the events request under test, not the admin's removal.
      async resolve(headers) {
        const session = await resolve(headers);
        if (held) return session;
        held = true;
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
    const app = createApp({ ...options, events: { signal: shutdown.signal } });
    cleanup.push(() => shutdown.abort());
    /** Ada, the admin, removes a member through this app's admin route. */
    const remove = async (id: string) => {
      const response = await app.request(`${deps.site.origin}/_studio/v1/admin/members/${id}`, {
        method: 'DELETE',
        headers: {
          host: deps.site.host,
          origin: deps.site.origin,
          cookie: ada.cookie,
          'x-openstudio-token': ada.csrf,
        },
      });
      expect(response.status).toBe(204);
    };
    return { app, remove, shutdown };
  };
  const first = build();
  const { app, remove, shutdown } = first;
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
  return {
    deps,
    remove,
    ada,
    bea,
    store,
    shutdown,
    request,
    connect,
    build,
    setTime: (now: number) => {
      time = now;
    },
  };
}

test('removing a member ends all their streams and keeps another member stream open', async () => {
  const f = await fixture();
  const removed = await f.connect(f.bea);
  const second = await f.connect(await signIn(f.deps, f.bea.member.email));
  const survivor = await f.connect(f.ada);
  cleanup.push(() => f.shutdown.abort());
  await f.remove(f.bea.member.id);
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
      { id: 'agent-chart', revision: 1, editor: { id: f.ada.member.id, name: f.ada.member.name } },
      { type: 'open', id: 'agent-chart', tab: 'same-tab' },
      { id: 'marker', revision: 1 },
    ],
    [
      { id: 'agent-chart', revision: 1, editor: { id: f.ada.member.id, name: f.ada.member.name } },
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
  await f.remove(f.bea.member.id);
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
  await f.remove(f.bea.member.id);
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

test('sign-out ends only that session streams and keeps another session of the member open', async () => {
  const f = await fixture();
  const closed = await f.connect(f.bea);
  const alsoClosed = await f.connect(f.bea);
  const other = await f.connect(await signIn(f.deps, f.bea.member.email));
  cleanup.push(() => f.shutdown.abort());
  const response = await f.request('/sign-out', f.bea, { method: 'POST' });
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/sign-in',
    '',
  ]);
  await f.store.put(chartFixture('after-sign-out'));
  await until(
    'signed-out streams to end and the other session to receive a marker',
    () =>
      (closed.ended() || closed.events.length > 0) &&
      (alsoClosed.ended() || alsoClosed.events.length > 0) &&
      (other.ended() || other.events.length > 0),
  );
  expect([
    closed.ended(),
    closed.events,
    alsoClosed.ended(),
    alsoClosed.events,
    other.ended(),
    other.events,
  ]).toEqual([true, [], true, [], false, [{ id: 'after-sign-out', revision: 1 }]]);
});

test('sign-out between the session check and registration refuses the old stream', async () => {
  const ready = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const f = await fixture({ ready: () => ready.resolve(), wait: release.promise });
  cleanup.push(() => {
    release.resolve();
    f.shutdown.abort();
  });
  const connecting = f.connect(f.bea);
  await ready.promise;
  const response = await f.request('/sign-out', f.bea, { method: 'POST' });
  expect(response.status).toBe(303);
  release.resolve();
  const stream = await connecting;
  cleanup.push(() => f.shutdown.abort());
  await f.store.put(chartFixture('after-raced-sign-out'));
  await until(
    'signed-out request to end or receive a marker',
    () => stream.ended() || stream.events.length > 0,
  );
  expect([stream.ended(), stream.events]).toEqual([true, []]);
});

test('session expiry ends its events stream without a sign-out request', async () => {
  const f = await fixture();
  // A non-remembered session does not slide forward when the events route resolves it.
  const signed = await f.deps.auth.api.signInEmail({
    body: { email: f.bea.member.email, password: PASSWORD, rememberMe: false },
    returnHeaders: true,
  });
  const cookie = signed.headers
    .getSetCookie()
    .filter((value) => !value.includes('_data='))
    .map((value) => value.split(';')[0])
    .join('; ');
  const session = await f.deps.sessions.resolve(new Headers({ cookie }));
  if (!session) throw new Error('Expected a non-remembered session.');
  const expiresAt = session.expiresAt;
  f.setTime(expiresAt - 1);
  const stream = await f.connect({ ...f.bea, cookie, sessionId: session.sessionId });
  cleanup.push(() => f.shutdown.abort());
  expect([stream.ended(), stream.events]).toEqual([false, []]);
  f.setTime(expiresAt + 1);
  await until('session expiry to end the stream', stream.ended);
  expect([stream.ended(), stream.events]).toEqual([true, []]);
});

test.each([
  'reset link',
  'reset password',
  'change password',
  'role change',
] as const)('%s ends all member streams and keeps another member stream open', async (path) => {
  const f = await fixture();
  const reset =
    path === 'reset password'
      ? createReset(
          f.deps.db,
          { userId: f.bea.member.id, createdBy: f.ada.member.id },
          f.deps.clock,
        )
      : null;
  const first = await signIn(f.deps, f.bea.member.email);
  const second = await signIn(f.deps, f.bea.member.email);
  const closed = await f.connect(first);
  const alsoClosed = await f.connect(second);
  const other = await f.connect(f.ada);
  cleanup.push(() => f.shutdown.abort());
  const member = `/_studio/v1/admin/members/${f.bea.member.id}`;
  let response: Response;
  if (reset)
    response = await f.request(`/reset/${reset.code}`, first, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: 'a replacement password' }),
    });
  else if (path === 'reset link')
    response = await f.request(`${member}/reset`, f.ada, { method: 'POST' });
  else
    response = await f.request(
      path === 'role change' ? `${member}/role` : '/_studio/v1/me/password',
      path === 'role change' ? f.ada : first,
      {
        method: path === 'role change' ? 'PUT' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          path === 'role change'
            ? { role: 'admin' }
            : { current: PASSWORD, next: 'a replacement password' },
        ),
      },
    );
  expect(response.status).toBe(
    {
      'reset password': 303,
      'reset link': 201,
      'role change': 200,
      'change password': 204,
    }[path],
  );
  await f.store.put(chartFixture('after-revocation'));
  await until(
    'revoked member streams to end and survivor to receive a marker',
    () =>
      (closed.ended() || closed.events.length > 0) &&
      (alsoClosed.ended() || alsoClosed.events.length > 0) &&
      other.events.length > 0,
  );
  expect([
    closed.ended(),
    closed.events,
    alsoClosed.ended(),
    alsoClosed.events,
    other.ended(),
    other.events,
  ]).toEqual([true, [], true, [], false, [{ id: 'after-revocation', revision: 1 }]]);
});
