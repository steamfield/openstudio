import { expect, test } from 'bun:test';
import { s3Publications } from '../../src/publish/s3';

test('a stable page is uploaded to one exact key with a short cache lifetime and no list', async () => {
  const requests: unknown[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url);
      requests.push([
        request.method,
        url.pathname,
        url.search,
        request.headers.get('content-type'),
        request.headers.get('cache-control'),
        request.headers.get('authorization')?.startsWith('AWS4-HMAC-SHA256 '),
        await request.text(),
      ]);
      return new Response(null, { status: 200 });
    },
  });
  try {
    const bucket = s3Publications({
      endpoint: server.url.origin,
      region: 'auto',
      bucket: 'publications',
      credentials: { accessKeyId: 'test', secretAccessKey: 'private' },
    });
    expect(bucket.purge).toBeUndefined();
    await bucket.put({
      key: 'c/123456789A/index.html',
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
        'First edition',
      ],
    ]);
  } finally {
    server.stop(true);
  }
});
