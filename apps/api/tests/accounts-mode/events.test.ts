/** Verifies member stream revocation and private agent open events through createApp. */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ChartEvent, readChartEvents } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAgentToken } from '../../src/accounts/agent-tokens';
import { removeMember } from '../../src/accounts/users';
import { createApp } from '../../src/app';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../helpers/accounts';
import { until } from '../helpers/until';

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** Builds accounts mode with a real event-emitting file store and two signed-in members. */
async function fixture() {
  const deps = accountsDeps();
  cleanup.push(() => deps.db.close());
  const folder = await mkdtemp(join(tmpdir(), 'accounts-events-'));
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  const store = await createFileStore(folder, { now: deps.clock.now });
  cleanup.push(() => store.close());
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const ada = await signIn(deps, 'ada@example.org');
  const bea = await signIn(deps, 'bea@example.org');
  const shutdown = new AbortController();
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder,
    version: 'test',
    store,
    assets: { embedded: new Map() },
    events: { signal: shutdown.signal },
    logger: createLogger('silent'),
    mcp: {
      origin: deps.site.origin,
      now: deps.clock.now,
      newId: () => 'agent-chart',
      render: null,
    },
  });
  cleanup.push(() => shutdown.abort());
  const request = (path: string, browser: Browser, init: RequestInit = {}) => {
    const headers = new Headers({
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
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
  return { deps, ada, bea, store, shutdown, request, connect };
}

test('removing a member ends all their streams and keeps another member stream open', async () => {
  const f = await fixture();
  const removed = await f.connect(f.bea);
  const second = await f.connect(await signIn(f.deps, f.bea.member.email));
  const survivor = await f.connect(f.ada);
  cleanup.push(() => f.shutdown.abort());
  removeMember(f.deps.db, f.bea.member.id, f.deps.sessions.accessChanged);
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
