/** Builds accounts-mode apps over real file stores and real member sessions. */
import { afterEach, expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChartMeta } from '@openstudio/library/types';
import { createApp } from '../../../src/app';
import { createAttribution } from '../../../src/attribution/attribution';
import { createFileStore, type FileStoreFs } from '../../../src/file-store/file-store';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Opens a temporary server with Ada and Bea and a settable file clock.
 * @throws Setup, filesystem and database errors when the fixture cannot open.
 */
export async function fixture(fs?: FileStoreFs) {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-attribution-'));
  const deps = accountsDeps();
  const clock = { time: 1000 };
  const logs: Record<string, unknown>[] = [];
  const logger = createLogger('warn', {
    write: (line: string) => {
      logs.push(JSON.parse(line));
    },
  });
  const attribution = createAttribution(deps.db, { logger });
  let store = await createFileStore(folder, {
    now: () => clock.time,
    logger,
    fs,
    createdAtFor: attribution.createdAtFor,
  });
  const abort = new AbortController();
  cleanups.push(async () => {
    abort.abort();
    await store.close();
    deps.db.close();
    await rm(folder, { recursive: true, force: true });
  });
  const ada = await setUp(deps);
  const bea = await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const browsers = { ada: await signIn(deps, ada.email), bea: await signIn(deps, bea.email) };
  const build = () =>
    createApp({
      mode: 'accounts',
      accounts: deps,
      site: deps.site,
      folder,
      store,
      logger,
      token: '',
      version: 'test',
      assets: { embedded: new Map() },
      events: { signal: abort.signal },
      mcp: {
        origin: deps.site.origin,
        now: () => clock.time,
        newId: () => 'agent-chart',
        render: null,
      },
    });
  let app = build();
  const request = (who: Browser, path: string, init: RequestInit = {}) => {
    const headers = new Headers({
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: who.cookie,
      'x-openstudio-token': who.csrf,
      'x-request-id': 'attribution-test',
    });
    new Headers(init.headers).forEach((value, key) => {
      headers.set(key, value);
    });
    return app.request(`${deps.site.origin}/_studio/v1${path}`, { ...init, headers });
  };
  return {
    folder,
    deps,
    ada,
    bea,
    browsers,
    clock,
    logs,
    logger,
    attribution,
    get store() {
      return store;
    },
    get app() {
      return app;
    },
    request,
    async reopen() {
      await store.close();
      store = await createFileStore(folder, {
        now: () => clock.time,
        logger,
        fs,
        createdAtFor: attribution.createdAtFor,
      });
      app = build();
    },
    async rawMeta(id = 'chart-1') {
      const meta = await store.getMeta(id);
      if (!meta) throw new Error(`Missing chart ${id}`);
      return meta;
    },
    async rawRecord(id = 'chart-1') {
      const record = await store.get(id);
      if (!record) throw new Error(`Missing chart ${id}`);
      return record;
    },
    put(who: Browser, body: string, match = '*', id = 'chart-1') {
      return request(who, `/charts/${id}`, {
        method: 'PUT',
        body,
        headers: {
          'content-type': 'text/plain',
          [match === '*' ? 'If-None-Match' : 'If-Match']: match,
        },
      });
    },
  };
}

/** Asserts the whole list, chart response and metadata response agree.
 * @throws Assertion failures when any HTTP read differs.
 */
export async function reads(f: Awaited<ReturnType<typeof fixture>>, meta: ChartMeta) {
  const browser = f.browsers.ada;
  const list = await f.request(browser, '/charts');
  expect([list.status, await list.json()]).toEqual([200, { charts: [meta], misnamed: [] }]);
  const get = await f.request(browser, `/charts/${meta.id}`);
  expect([get.status, get.headers.get('etag'), await get.json()]).toEqual([
    200,
    `"${meta.revision}"`,
    { meta, body: (await f.store.get(meta.id))?.body },
  ]);
  const response = await f.request(browser, `/charts/${meta.id}/meta`);
  expect([response.status, await response.json()]).toEqual([200, meta]);
}
