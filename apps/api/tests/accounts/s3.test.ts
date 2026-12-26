/** The exact requests an S3 bucket receives, and where readers find what was put there. */
import { afterEach, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { FONT_FACES } from '../../src/fonts';
import { createServerGeography } from '../../src/geography';
import { buildPublication } from '../../src/publish/build';
import { purgeUrls } from '../../src/publish/purge';
import { s3Publications } from '../../src/publish/s3';

const PAGE = 'c/123456789A/index.html';

const servers: { stop(force: boolean): void }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

/** A bucket that keeps what is put, answers every other request with `status`, and logs them all. */
function bucketServer(status = 200) {
  const requests: unknown[] = [];
  const objects = new Map<string, string>();
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      const body = await request.text();
      requests.push([
        request.method,
        url.pathname,
        url.search,
        request.headers.get('content-type'),
        request.headers.get('cache-control'),
        request.headers.get('authorization')?.startsWith('AWS4-HMAC-SHA256 '),
        request.headers.get('x-amz-security-token'),
        body,
      ]);
      if (request.method === 'PUT') objects.set(url.pathname, body);
      return new Response(null, { status: request.method === 'PUT' ? 200 : status });
    },
  });
  servers.push(server);
  const open = (prefix?: string) =>
    s3Publications({
      endpoint: server.url.origin,
      region: 'auto',
      bucket: 'publications',
      prefix,
      credentials: { accessKeyId: 'test', secretAccessKey: 'private' },
    });
  return { requests, objects, open };
}

test('a stable page is uploaded to one exact key with a short cache lifetime and no list', async () => {
  const { requests, open } = bucketServer();
  const bucket = open();
  expect(bucket.purge).toBeUndefined();
  await bucket.put({
    key: PAGE,
    cache: 'stable',
    contentType: 'text/html; charset=utf-8',
    contents: 'First edition',
  });
  expect(requests).toEqual([
    [
      'PUT',
      '/publications/c/123456789A/index.html',
      '',
      'text/html; charset=utf-8',
      'public, max-age=60',
      true,
      null,
      'First edition',
    ],
  ]);
});

test.each(['charts', 'team/charts'])(
  'the prefix %s is in every requested path but in no key an error names',
  async (prefix) => {
    const { requests, open } = bucketServer(403);
    const bucket = open(prefix);
    await bucket.put({ key: PAGE, cache: 'stable', contentType: 'text/html', contents: 'Page' });
    await expect(bucket.read(PAGE)).rejects.toThrow(
      /^Publication storage refused the read of c\/123456789A\/index\.html \(HTTP 403\)$/,
    );
    await expect(bucket.remove(PAGE)).rejects.toThrow(
      /^Publication storage refused the remove of c\/123456789A\/index\.html \(HTTP 403\)$/,
    );
    const path = `/publications/${prefix}/c/123456789A/index.html`;
    expect(requests.map((request) => (request as string[]).slice(0, 2))).toEqual([
      ['PUT', path],
      ['GET', path],
      ['DELETE', path],
    ]);
    await expect(bucket.read(`${prefix}/${PAGE}`)).rejects.toThrow('Invalid publication key');
  },
);

/** An editor build with just the files a published page loads. */
function readerAssets() {
  const paths = ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'];
  const manifest = {
    runtime: 'b'.repeat(64),
    loader: paths[0],
    entry: paths[1],
    styles: paths[2],
    files: paths.map((path) => ({ path, bytes: path.length, gzip: 1 })),
  };
  const files = [...paths.map((path) => [path, path]), ['files.json', JSON.stringify(manifest)]];
  const encoder = new TextEncoder();
  return {
    embedded: new Map(files.map(([path, text]) => [`/embed/${path}`, encoder.encode(text)])),
  };
}

test("a page's runtime, styles, fonts and purged addresses resolve under a reader address with a path", async () => {
  const base = 'https://cdn.example.org/desk/';
  const { objects, open } = bucketServer();
  const { built } = await buildPublication(
    {
      base,
      assets: readerAssets(),
      geography: createServerGeography(),
      themes: createMemoryThemeStore(),
      bundled: await Promise.all(
        FONT_FACES.map(async (face) => ({
          ...face,
          data: await readFile(resolve(import.meta.dirname, '../../src', face.path)),
        })),
      ),
    },
    newProject({ ...structuredClone(revenueSpec), width: 600, height: 400 }),
    { publicId: '123456789A', version: 1, noindex: true },
  );
  const bucket = open('team/charts');
  for (const file of built.files) await bucket.put(file);
  expect(built.url).toBe('https://cdn.example.org/desk/c/123456789A/');

  const stored = (key: string) => objects.get(`/publications/team/charts/${key}`) ?? '';
  const page = stored(PAGE);
  const loaded = [
    ...page.matchAll(/<(?:link rel="stylesheet" href|script type="module" src|img src)="([^"]+)"/g),
    ...stored('c/123456789A/v/1/fonts/fonts.css').matchAll(/url\("([^"]+)"\)/g),
  ].map(([, url]) => url);
  const runtime = `runtime/${'b'.repeat(64)}`;
  expect(loaded).toEqual(
    expect.arrayContaining([
      `${base}${runtime}/runtime.js`,
      `${base}${runtime}/openchart.css`,
      `${base}c/123456789A/v/1/fonts/fonts.css`,
      expect.stringMatching(/^https:\/\/cdn\.example\.org\/desk\/fonts\/[a-f0-9]{64}\.woff2$/),
    ]),
  );
  const missing = loaded.filter((url) => !url.startsWith(base) || !stored(url.slice(base.length)));
  expect(missing).toEqual([]);
  expect(purgeUrls(base, [PAGE])).toEqual([
    'https://cdn.example.org/desk/c/123456789A/index.html',
    'https://cdn.example.org/desk/c/123456789A/',
  ]);
});
