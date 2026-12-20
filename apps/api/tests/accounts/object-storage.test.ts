/** The R2 adapter against a loopback S3 listener that checks every signature and stores real bytes. */
import { afterEach, expect, test } from 'bun:test';
import { AwsV4Signer } from 'aws4fetch';
import { type BucketSettings, PublicationStorageError, r2Publications } from '../../src/publish/r2';
import { describePublishStorage } from './publish-storage-contract';

const SECRET = 'bucket-secret-value';

interface StoredObject {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string | null;
  cacheControl: string | null;
}

const servers: { stop(force: boolean): void }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
});

/** Recomputes the request's SigV4 signature over the headers it says it signed. */
async function signatureMatches(request: Request, body: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const authorization = request.headers.get('authorization') ?? '';
  const signedNames = /SignedHeaders=([^,]+)/.exec(authorization)?.[1]?.split(';') ?? [];
  const headers = new Headers();
  for (const name of signedNames) headers.set(name, request.headers.get(name) ?? '');
  const expected = await new AwsV4Signer({
    method: request.method,
    url: request.url,
    headers,
    body: body.byteLength > 0 ? body : undefined,
    accessKeyId: 'key-id',
    secretAccessKey: SECRET,
    service: 's3',
    region: 'auto',
    datetime: request.headers.get('x-amz-date') ?? '',
  }).sign();
  return expected.headers.get('authorization') === authorization;
}

/** True when the request is signed with this bucket's key for region auto and service s3. */
async function signedForBucket(request: Request, body: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const authorization = request.headers.get('authorization') ?? '';
  const scoped =
    authorization.includes('Credential=key-id/') && authorization.includes('/auto/s3/');
  return scoped && (await signatureMatches(request, body));
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** A bucket named `publications` that answers only exact object requests. */
function fakeBucket() {
  const objects = new Map<string, StoredObject>();
  const requests: string[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      const body = new Uint8Array(await request.arrayBuffer());
      requests.push(`${request.method} ${url.pathname}${url.search}`);
      if (!(await signedForBucket(request, body)))
        return new Response('SignatureDoesNotMatch', { status: 403 });
      const key = url.pathname.slice('/publications/'.length);
      if (!url.pathname.startsWith('/publications/') || url.search || !key)
        return new Response('not an object request', { status: 400 });
      if (request.method === 'PUT') {
        if (request.headers.get('x-amz-content-sha256') !== (await sha256(body)))
          return new Response('XAmzContentSHA256Mismatch', { status: 400 });
        objects.set(key, {
          bytes: body,
          contentType: request.headers.get('content-type'),
          cacheControl: request.headers.get('cache-control'),
        });
        return new Response(null, { status: 200 });
      }
      if (request.method === 'DELETE') {
        objects.delete(key);
        return new Response(null, { status: 204 });
      }
      const object = objects.get(key);
      return object ? new Response(object.bytes) : new Response('NoSuchKey', { status: 404 });
    },
  });
  servers.push(server);
  return { objects, requests, origin: server.url.origin };
}

function settings(endpoint: string, extra: Partial<BucketSettings> = {}): BucketSettings {
  return {
    endpoint,
    region: 'auto',
    bucket: 'publications',
    accessKeyId: 'key-id',
    secretAccessKey: SECRET,
    base: 'https://cdn.example.org/',
    ...extra,
  };
}

/** A listener that answers every request with one fixed response and counts them. */
function answering(respond: () => Response | Promise<Response>) {
  const calls: string[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
      return respond();
    },
  });
  servers.push(server);
  return { calls, origin: server.url.origin };
}

describePublishStorage(async () => r2Publications(settings(fakeBucket().origin)));

test('each object keeps its content type and its cache lifetime, and only exact keys are requested', async () => {
  const bucket = fakeBucket();
  const storage = r2Publications(settings(bucket.origin));
  await storage.put({
    key: 'runtime/abc123/embed.mjs',
    contents: 'export {}',
    contentType: 'text/javascript',
    cache: 'shared',
  });
  await storage.put({
    key: 'c/123456789A/v/2/data.csv',
    contents: new Uint8Array([97, 44, 98]),
    contentType: 'text/csv; charset=utf-8',
    cache: 'version',
  });
  expect(Object.fromEntries(bucket.objects)).toEqual({
    'runtime/abc123/embed.mjs': {
      bytes: new TextEncoder().encode('export {}'),
      contentType: 'text/javascript',
      cacheControl: 'public, max-age=31536000, immutable',
    },
    'c/123456789A/v/2/data.csv': {
      bytes: new Uint8Array([97, 44, 98]),
      contentType: 'text/csv; charset=utf-8',
      cacheControl: 'public, max-age=86400',
    },
  });
  expect(bucket.requests).toEqual([
    'PUT /publications/runtime/abc123/embed.mjs',
    'PUT /publications/c/123456789A/v/2/data.csv',
  ]);
});

test('a refused write names the key and status but not the response text or secret', async () => {
  const refusing = answering(
    () => new Response(`SignatureDoesNotMatch ${SECRET}`, { status: 403 }),
  );
  const storage = r2Publications(settings(refusing.origin));
  const write = storage.put({
    key: 'c/123456789A/index.html',
    contents: 'x',
    contentType: 'text/html',
    cache: 'stable',
  });
  await expect(write).rejects.toThrow(
    new PublicationStorageError(
      'Publication storage refused the write of c/123456789A/index.html (HTTP 403)',
    ),
  );
  expect(refusing.calls).toEqual(['PUT /publications/c/123456789A/index.html']);
});

test('a failed read is an error, not a missing object', async () => {
  const failing = answering(() => new Response('InternalError', { status: 500 }));
  await expect(
    r2Publications(settings(failing.origin)).read('c/123456789A/index.html'),
  ).rejects.toThrow('Publication storage refused the read of c/123456789A/index.html (HTTP 500)');
});

test('a failed delete is an error, while a missing object counts as removed', async () => {
  const failing = answering(() => new Response('InternalError', { status: 503 }));
  await expect(
    r2Publications(settings(failing.origin)).remove('c/123456789A/index.html'),
  ).rejects.toThrow('Publication storage refused the remove of c/123456789A/index.html (HTTP 503)');
  const missing = answering(() => new Response('NoSuchKey', { status: 404 }));
  await r2Publications(settings(missing.origin)).remove('c/123456789A/index.html');
  expect(missing.calls).toEqual(['DELETE /publications/c/123456789A/index.html']);
});

test('a redirect is refused and never followed', async () => {
  const elsewhere = answering(() => new Response('moved here'));
  const redirecting = answering(() =>
    Response.redirect(`${elsewhere.origin}/publications/c/123456789A/index.html`, 307),
  );
  await expect(
    r2Publications(settings(redirecting.origin)).read('c/123456789A/index.html'),
  ).rejects.toThrow('Publication storage redirected the read of c/123456789A/index.html');
  expect(elsewhere.calls).toEqual([]);
});

test('a bucket that never answers times out with a storage error', async () => {
  let release = () => {};
  const held = new Promise<Response>((resolve) => {
    release = () => resolve(new Response(null));
  });
  const silent = answering(() => held);
  try {
    const storage = r2Publications(settings(silent.origin, { timeoutMs: 100 }));
    const failure = await storage.read('c/123456789A/index.html').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PublicationStorageError);
    expect((failure as Error).message).toBe(
      'Publication storage did not answer the read of c/123456789A/index.html',
    );
    expect(((failure as Error).cause as Error).name).toBe('TimeoutError');
  } finally {
    release();
  }
});

test('a closed port is a storage error that keeps its cause', async () => {
  const closed = answering(() => new Response(null));
  servers.pop()?.stop(true);
  const failure = await r2Publications(settings(closed.origin))
    .remove('c/123456789A/index.html')
    .catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(PublicationStorageError);
  expect((failure as Error).message).toBe(
    'Publication storage did not answer the remove of c/123456789A/index.html',
  );
  expect((failure as Error).cause).toBeDefined();
});

test('endpoints that would expose credentials are refused before any request', () => {
  expect(() => r2Publications(settings('http://storage.example.org'))).toThrow(
    'Publication storage endpoint must use HTTPS',
  );
  expect(() => r2Publications(settings('https://storage.example.org/?x=1'))).toThrow(
    'Publication storage endpoint must not include credentials, a query or a fragment',
  );
  expect(() =>
    r2Publications(settings('https://storage.example.org', { bucket: '../other' })),
  ).toThrow('Publication bucket name is malformed');
});
