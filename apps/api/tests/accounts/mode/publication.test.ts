/** Exercise the member and reader boundaries against the real renderer, SQLite and disk. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import type { PublishStatus } from '@openstudio/library/publishing';
import { createApp } from '../../../src/app';
import { diskPublications } from '../../../src/file-store/publications';
import { FONT_FACES } from '../../../src/fonts';
import { createServerGeography } from '../../../src/geography';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';

async function fixture() {
  const folder = await mkdtemp(join(tmpdir(), 'studio-publications-'));
  await mkdir(join(folder, '.openstudio/tmp'), { recursive: true });
  const accounts = accountsDeps();
  await setUp(accounts);
  await addMember(accounts, { name: 'Bea', email: 'bea@example.org' });
  await addMember(accounts, { name: 'Cal', email: 'cal@example.org' });
  const admin = await signIn(accounts, 'ada@example.org');
  const member = await signIn(accounts, 'bea@example.org');
  const colleague = await signIn(accounts, 'cal@example.org');
  const site = accounts.site;
  const store = createMemoryStore();
  const project = newProject({ ...structuredClone(revenueSpec), width: 600, height: 400 });
  const meta = await store.put({
    meta: recordFor(project, null, Date.now()),
    body: serializeProject(project),
  });
  const path = `/charts/${meta.id}/publish`;
  const storage = diskPublications(folder);
  const entries = ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'];
  const embedded = new Map(
    entries.map((name) => [`/embed/${name}`, new TextEncoder().encode(name)]),
  );
  const runtime = 'b'.repeat(64);
  embedded.set(
    '/embed/files.json',
    new TextEncoder().encode(
      JSON.stringify({
        runtime,
        entry: entries[1],
        styles: entries[2],
        loader: entries[0],
        files: entries.map((path) => ({ path, bytes: path.length, gzip: 1 })),
      }),
    ),
  );
  const assets = { embedded };
  const reader = {
    base: `${site.origin}/p/`,
    assets,
    geography: createServerGeography(),
    themes: createMemoryThemeStore(),
    bundled: await Promise.all(
      FONT_FACES.map(async (face) => ({
        ...face,
        data: await readFile(resolve(import.meta.dirname, '../../../src', face.path)),
      })),
    ),
  };
  const start = () =>
    createApp({
      mode: 'accounts',
      site,
      accounts,
      store,
      assets,
      token: '',
      version: 'test',
      folder,
      logger: createLogger('silent'),
      publishing: { reader, storage },
    });
  let app = start();
  const request = (url: string, who: Browser = member, init: RequestInit = {}) =>
    app.request(`${site.origin}/_studio/v1${url}`, {
      ...init,
      headers: {
        host: site.host,
        origin: site.origin,
        cookie: who.cookie,
        'x-openstudio-token': who.csrf,
        'content-type': 'application/json',
        ...init.headers,
      },
    });
  const publish = (expectedVersion: number, revision = meta.revision) =>
    request(path, member, {
      method: 'POST',
      headers: { 'if-match': `"${revision}"` },
      body: JSON.stringify({ expectedVersion, noindex: true }),
    });
  const readerGet = (url: string, host = site.host) =>
    app.request(url, { headers: { host, origin: 'https://news.example.org' } });
  return {
    admin,
    member,
    colleague,
    request,
    publish,
    path,
    meta,
    store,
    project,
    readerGet,
    storage,
    site,
    runtime,
    restart() {
      app = start();
    },
    async close() {
      accounts.db.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.close());
async function result(response: Response): Promise<PublishStatus> {
  const body = await response.json();
  if (response.status !== 200) throw new Error(JSON.stringify(body));
  return body;
}

test('publishes only a saved revision and serves the stable page with isolated, embeddable headers', async () => {
  const { path, request, meta, publish, readerGet, site } = f;
  expect((await publish(0, meta.revision + 1)).status).toBe(412);
  const first = await result(await publish(0));
  expect(first).toMatchObject({
    version: 1,
    published: true,
    changed: false,
    canUnpublish: true,
    noindex: true,
    publisher: 'Bea',
  });
  if (first.publishedAt === null) throw new Error('Missing publication date');
  const url = first.url ?? '';
  expect(url).toMatch(/^https:\/\/studio\.example\.org\/p\/c\/[1-9A-HJ-NP-Za-km-z]{10}\/$/);
  expect(first.versions).toEqual([{ version: 1, createdAt: first.publishedAt, url: `${url}v/1/` }]);
  f.restart();
  expect(await result(await request(path))).toEqual(first);
  const page = await readerGet(url);
  expect(page.status).toBe(200);
  expect(page.headers.get('content-security-policy')).toContain(
    'sandbox allow-scripts allow-downloads;',
  );
  expect(page.headers.get('content-security-policy')).toContain('frame-ancestors *');
  expect(page.headers.get('content-security-policy')).not.toContain('allow-same-origin');
  expect(page.headers.get('set-cookie')).toBeNull();
  expect(page.headers.get('cache-control')).toBe('public, max-age=60');
  expect(await page.text()).toContain(`${url}v/1/fallback.png`);
  const script = await readerGet(`${site.origin}/p/runtime/${f.runtime}/runtime.js`);
  expect([
    script.status,
    script.headers.get('access-control-allow-origin'),
    script.headers.get('cross-origin-resource-policy'),
    await script.text(),
  ]).toEqual([200, '*', 'cross-origin', 'runtime/runtime.js']);
  expect((await readerGet(`${url}unknown`)).status).toBe(404);
  expect((await readerGet(url, 'another.test')).status).toBe(421);
  expect((await readerGet(`${site.origin}/_studio/v1/me`)).status).toBe(401);
  expect((await request(`/charts/${meta.id}?at=1000`, f.member, { method: 'DELETE' })).status).toBe(
    409,
  );
});

test('a changed chart has one winning correction, a retained version, and an admin takedown', async () => {
  const first = await result(await f.publish(0));
  const changed = {
    ...f.project,
    spec: { ...f.project.spec, chrome: { ...f.project.spec.chrome, title: 'Correction' } },
  };
  const meta = await f.store.put({ meta: f.meta, body: serializeProject(changed) });
  expect((await result(await f.request(f.path))).changed).toBe(true);
  const [response, stale] = await Promise.all([
    f.publish(1, meta.revision),
    f.publish(1, meta.revision),
  ]);
  const next = await result(response);
  expect([stale.status, (await stale.json()).error.code]).toEqual([409, 'stale_version']);
  expect(next).toMatchObject({ url: first.url, changed: false, version: 2, title: 'Correction' });
  expect(await (await f.readerGet(next.url ?? '')).text()).toContain('Correction');
  expect(await (await f.readerGet(first.versions[0].url)).text()).not.toContain('Correction');
  const remove = (who: Browser) =>
    f.request(`${f.path}?expectedVersion=2`, who, { method: 'DELETE' });
  expect((await remove(f.colleague)).status).toBe(403);
  expect((await f.request('/admin/published', f.member)).status).toBe(403);
  expect((await f.request('/admin/published', f.admin)).status).toBe(200);
  expect(await result(await remove(f.admin))).toMatchObject({
    version: 2,
    published: false,
    versions: [],
    snippets: null,
  });
  expect(await (await f.readerGet(next.url ?? '')).text()).toContain(
    'This chart is no longer available',
  );
  expect((await f.readerGet(first.versions[0].url)).status).toBe(404);
  expect(await result(await f.publish(2, meta.revision))).toMatchObject({
    version: 3,
    published: true,
    url: first.url,
  });
});
test('admin switch and malformed preconditions stop publication before rendering', async () => {
  const post = (body: unknown, match: string) =>
    f.request(f.path, f.member, {
      method: 'POST',
      headers: { 'if-match': match },
      body: JSON.stringify(body),
    });
  for (const [body, match] of [
    [{}, '*'],
    [{ expectedVersion: -1 }, '"1"'],
    [{ noindex: 'true' }, '"1"'],
    [{}, '1'],
  ] as const)
    expect((await post(body, match)).status).toBe(400);
  const toggle = (actor: Browser) =>
    f.request('/admin/published', actor, {
      method: 'PUT',
      body: JSON.stringify({ enabled: false }),
    });
  expect((await toggle(f.member)).status).toBe(403);
  expect(await (await toggle(f.admin)).json()).toEqual({ enabled: false });
  f.restart();
  const response = await f.publish(0);
  expect([response.status, (await response.json()).error.code]).toEqual([403, 'publish_off']);
  expect(await (await f.request('/published')).json()).toEqual({ enabled: false, charts: [] });
});
