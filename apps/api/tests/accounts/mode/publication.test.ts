import { afterEach, beforeEach, expect, test } from 'bun:test';
import { serializeProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import type { Browser } from '../../helpers/accounts';
import { fixture, result } from './publication-fixture';

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.close());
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

test('moving a disk library updates reader links without publishing a later draft', async () => {
  const old = f.site.origin;
  const next = 'https://desk.example.org';
  const title = `Keep ${old}/p/ in the title`;
  const project = {
    ...f.project,
    spec: { ...f.project.spec, chrome: { ...f.project.spec.chrome, title } },
  };
  const saved = await f.store.put({ meta: f.meta, body: serializeProject(project) });
  const first = await result(await f.publish(0, saved.revision));
  const url = first.url ?? '';
  const page = await (await f.readerGet(url)).text();
  const css = await (await f.readerGet(`${url}v/1/fonts/fonts.css`)).text();
  expect(page).toContain('<link rel="icon" href="data:,">');
  expect(css).toContain(`url("${old}/p/fonts/`);
  const listed = await (await f.request('/published')).json();
  const draft = await f.store.put({ meta: saved, body: serializeProject(f.project) });
  f.restart(next);
  const moved = (text: string) =>
    text.replaceAll(old, next).replaceAll(`Keep ${next}`, `Keep ${old}`);
  const live = moved(url);
  const expected = JSON.parse(moved(JSON.stringify({ ...first, changed: true })));
  expect(await result(await f.request(f.path))).toEqual(expected);
  expect(await (await f.request('/admin/published', f.admin)).json()).toEqual(
    JSON.parse(moved(JSON.stringify(listed))),
  );
  expect(await (await f.readerGet(live)).text()).toBe(moved(page));
  expect(await (await f.readerGet(`${live}v/1/fonts/fonts.css`)).text()).toBe(moved(css));
  const updated = await result(await f.publish(1, draft.revision));
  expect(updated.url).toBe(live);
  expect(updated.versions.map((version) => version.url)).toEqual([`${live}v/2/`, `${live}v/1/`]);
  expect(await (await f.readerGet(`${live}v/1/`)).text()).toBe(moved(page));
});

test('a takedown uses the current runtime address and survives another server move', async () => {
  const first = await result(await f.publish(0));
  const path = new URL(first.url ?? '').pathname;
  const desk = 'https://desk.example.org';
  f.restart(desk);
  const taken = await result(
    await f.request(`${f.path}?expectedVersion=1`, f.member, { method: 'DELETE' }),
  );
  expect(taken).toEqual({
    ...first,
    url: desk + path,
    fingerprint: null,
    published: false,
    canUnpublish: false,
    snippets: null,
    versions: [],
  });
  // The stored file must work by itself too: object storage serves it directly.
  const file = await f.storage.read(`${path.slice('/p/'.length)}index.html`);
  const panel = new TextDecoder().decode(file ?? undefined);
  expect(panel).toContain(
    `<script type="module" src="${desk}/p/runtime/${f.runtime}/runtime.js"></script>`,
  );
  const next = 'https://newsroom.example.org';
  f.restart(next);
  const page = await f.readerGet(next + path);
  expect(await page.text()).toBe(
    panel.replace(desk, next).replace('</head>', '<link rel="icon" href="data:,"></head>'),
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
  const both = await Promise.all([f.publish(1, meta.revision), f.publish(1, meta.revision)]);
  // Either request can reach the writer first; exactly one wins.
  const [response, stale] = both.toSorted((a, b) => a.status - b.status);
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

test.each(['chart', 'map'])(
  'refuses a %s beyond its edition size limit before uploading',
  async (kind) => {
    const project =
      kind === 'map' ? chartProject('choropleth', { seed: 3, geography: 'us-states' }) : f.project;
    // This fits in a saved project. The reader includes the description in its metadata,
    // fallback and inline document, pushing the numbered edition past 50 MB.
    delete project.spec.chrome?.subtitle;
    project.spec.a11y = { description: 'A'.repeat(10_100_000) };
    const saved = await f.store.put({ meta: f.meta, body: serializeProject(project) });
    const response = await f.publish(0, saved.revision);
    const { error } = await response.json();
    expect([response.status, error?.code, error?.message]).toEqual([
      413,
      'publish_size',
      kind === 'map'
        ? 'This map exceeds the 50 MB publication limit. Simplify the boundaries or reduce the data.'
        : 'This chart exceeds the 50 MB publication limit. Reduce its data or fonts.',
    ]);
    expect(await result(await f.request(f.path))).toMatchObject({
      published: false,
      version: 0,
      versions: [],
    });
  },
);

test('the daily allowance includes its last edition and then preserves that live edition', async () => {
  f.limits.daily = 1;
  const first = await result(await f.publish(0));
  const response = await f.publish(1);
  const { error } = await response.json();
  expect([response.status, error?.code, error?.message]).toEqual([
    429,
    'publish_quota',
    "You've reached today's publishing limit on this server.",
  ]);
  expect(await result(await f.request(f.path))).toEqual(first);
});

test('removing the publisher leaves the public link and its edition available', async () => {
  const first = await result(await f.publish(0));
  const url = first.url ?? '';
  const before = await (await f.readerGet(url)).text();
  expect(before).toContain(`${url}v/1/fallback.png`);
  expect(
    (await f.request(`/admin/members/${f.member.member.id}`, f.admin, { method: 'DELETE' })).status,
  ).toBe(204);
  const page = await f.readerGet(url);
  expect([page.status, await page.text()]).toEqual([200, before]);
});
