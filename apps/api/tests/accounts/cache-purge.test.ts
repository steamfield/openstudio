/** Zone purges by absolute URL against a loopback listener that answers like Cloudflare's API. */
import { afterEach, expect, test } from 'bun:test';
import {
  CachePurgeError,
  cachePurge,
  PURGE_BATCH_SIZE,
  withCachePurge,
} from '../../src/publish/purge';
import { s3Publications } from '../../src/publish/s3';

const ZONE = '0123456789abcdef0123456789abcdef';
const BASE = 'https://cdn.example.org/';

interface PurgeCall {
  path: string;
  authorization: string | null;
  files: string[];
}

const servers: { stop(force: boolean): void }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

/** A purge API whose answer to the nth call comes from `answer(n)`. */
function purgeApi(answer: (call: number) => Response = () => Response.json({ success: true })) {
  const calls: PurgeCall[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const body = (await request.json()) as { files: string[] };
      calls.push({
        path: new URL(request.url).pathname,
        authorization: request.headers.get('authorization'),
        files: body.files,
      });
      return answer(calls.length);
    },
  });
  servers.push(server);
  return { calls, api: `${server.url.origin}/client/v4/` };
}

function versionKeys(count: number): string[] {
  return Array.from({ length: count }, (_, n) => `c/123456789A/v/1/font-${n}.woff2`);
}

test('purges the absolute URL of each key and the directory URL of each page', async () => {
  const { calls, api } = purgeApi();
  await cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api })([
    'c/123456789A/index.html',
    'c/123456789A/embed.js',
    'c/123456789A/v/3/index.html',
  ]);
  expect(calls).toEqual([
    {
      path: `/client/v4/zones/${ZONE}/purge_cache`,
      authorization: 'Bearer zone-token',
      files: [
        `${BASE}c/123456789A/index.html`,
        `${BASE}c/123456789A/`,
        `${BASE}c/123456789A/embed.js`,
        `${BASE}c/123456789A/v/3/index.html`,
        `${BASE}c/123456789A/v/3/`,
      ],
    },
  ]);
});

test('splits a long list into batches the API accepts and sends every URL once', async () => {
  const { calls, api } = purgeApi();
  const keys = versionKeys(PURGE_BATCH_SIZE * 2 + 5);
  await cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api })(keys);
  expect(calls.map(({ files }) => files.length)).toEqual([PURGE_BATCH_SIZE, PURGE_BATCH_SIZE, 5]);
  expect(calls.flatMap(({ files }) => files)).toEqual(keys.map((key) => `${BASE}${key}`));
});

test('a refused batch fails the purge after the remaining batches are still sent', async () => {
  const { calls, api } = purgeApi((call) =>
    call === 2
      ? Response.json({ success: false, errors: [{ message: 'zone-token rejected' }] })
      : Response.json({ success: true }),
  );
  const purge = cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api });
  const failure = await purge(versionKeys(PURGE_BATCH_SIZE * 2 + 1)).catch(
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(CachePurgeError);
  expect((failure as Error).message).toBe('Cache purge failed for 1 of 3 batches');
  expect(((failure as Error).cause as AggregateError).errors.map(String)).toEqual([
    'CachePurgeError: Cache purge refused (HTTP 200)',
  ]);
  expect(calls.length).toBe(3);
});

test('an HTTP refusal fails the purge without the response text', async () => {
  const { api } = purgeApi(() =>
    Response.json(
      { success: false, errors: [{ message: 'Authentication error' }] },
      { status: 403 },
    ),
  );
  const purge = cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api });
  const failure = await purge(['c/123456789A/embed.js']).catch((error: unknown) => error);
  expect((failure as Error).message).toBe('Cache purge failed for 1 of 1 batches');
  expect(((failure as Error).cause as AggregateError).errors.map(String)).toEqual([
    'CachePurgeError: Cache purge refused (HTTP 403)',
  ]);
});

test('a redirected purge is refused and not followed', async () => {
  const elsewhere = purgeApi();
  const { api } = purgeApi(() => Response.redirect(elsewhere.api, 307));
  const purge = cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api });
  const failure = await purge(['c/123456789A/embed.js']).catch((error: unknown) => error);
  expect(((failure as Error).cause as AggregateError).errors.map(String)).toEqual([
    'CachePurgeError: Cache purge was redirected',
  ]);
  expect(elsewhere.calls).toEqual([]);
});

test('an unsafe key refuses the whole purge before any request', async () => {
  const { calls, api } = purgeApi();
  const purge = cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api });
  await expect(purge(['c/123456789A/embed.js', 'c/../server.db'])).rejects.toThrow(
    'Invalid publication key',
  );
  expect(calls).toEqual([]);
});

test('an empty key list sends nothing', async () => {
  const { calls, api } = purgeApi();
  await cachePurge({ zoneId: ZONE, token: 'zone-token', base: BASE, api })([]);
  expect(calls).toEqual([]);
});

test('malformed zone settings are refused when the purge is built', () => {
  expect(() => cachePurge({ zoneId: 'zone', token: 't', base: BASE })).toThrow(
    'Cache purge zone id is malformed',
  );
  expect(() => cachePurge({ zoneId: ZONE, token: 't', base: 'https://cdn.example.org' })).toThrow(
    'Public base address must end with /',
  );
  expect(() => cachePurge({ zoneId: ZONE, token: 't', base: 'http://cdn.example.org/' })).toThrow(
    'Public base address must use HTTPS',
  );
});

test('a bucket offers purge only when a zone is configured', () => {
  const bucket = {
    endpoint: 'https://account.r2.cloudflarestorage.com',
    region: 'auto',
    bucket: 'publications',
    credentials: { accessKeyId: 'key-id', secretAccessKey: 'secret' },
  };
  expect(withCachePurge(s3Publications(bucket), BASE).purge).toBeUndefined();
  expect(
    withCachePurge(s3Publications(bucket), BASE, { zoneId: ZONE, token: 't' }).purge,
  ).toBeInstanceOf(Function);
});
