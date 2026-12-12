/** Covers theme font asset routes: caching, limits, missing hashes and upload streaming. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { MAX_FONT_BYTES } from '@openstudio/core/theme/files';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { deps, fixture, missingFont, refusal, signInMembers } from './theme-routes.test-support';

beforeAll(signInMembers);
afterAll(() => deps.db.close());

test('font assets return the SHA-256 and exact binary bytes with immutable private caching', async () => {
  const { request } = fixture();
  const id = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const uploaded = await request('/theme-assets', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: new Blob(['abc']),
  });
  expect([uploaded.status, await uploaded.json()]).toEqual([200, { id }]);
  const downloaded = await request(`/theme-assets/${id}`);
  expect([
    downloaded.status,
    downloaded.headers.get('content-type'),
    downloaded.headers.get('cache-control'),
    [...new Uint8Array(await downloaded.arrayBuffer())],
  ]).toEqual([
    200,
    'application/octet-stream',
    'private, max-age=31536000, immutable',
    [97, 98, 99],
  ]);
});

test('font uploads accept the limit, refuse one byte over and refuse empty bytes', async () => {
  const { request } = fixture();
  const send = (size: number) =>
    request('/theme-assets', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(size),
    });
  const accepted = await send(MAX_FONT_BYTES);
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(MAX_FONT_BYTES))),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  expect([accepted.status, await accepted.json()]).toEqual([200, { id: hash }]);
  for (const size of [MAX_FONT_BYTES + 1, 21 * 1024 * 1024])
    await refusal(await send(size), 413, {
      code: 'payload_too_large',
      message: 'This font is over 2 MB. Choose a file of 2 MB or less.',
    });
  await refusal(await send(0), 400, { code: 'bad_request', message: 'Invalid request.' });
});

test('invalid and missing font hashes return theme_asset_missing before invalid-id store access', async () => {
  const fail = async (): Promise<never> => {
    throw new Error('Store must not be accessed');
  };
  const { request } = fixture({ ...createMemoryThemeStore(), getAsset: fail });
  for (const id of ['abc', 'g'.repeat(64), 'A'.repeat(64)])
    await refusal(await request(`/theme-assets/${id}`), 404, {
      code: 'theme_asset_missing',
      message: missingFont,
      assetIds: [id],
    });
  const real = fixture();
  await refusal(await real.request(`/theme-assets/${'a'.repeat(64)}`), 404, {
    code: 'theme_asset_missing',
    message: missingFont,
    assetIds: ['a'.repeat(64)],
  });
});

test('font uploads refuse known oversized bodies before reading their stream', async () => {
  const { request } = fixture();
  for (const size of [MAX_FONT_BYTES + 1, 21 * 1024 * 1024]) {
    const body = new ReadableStream<Uint8Array>(
      {
        pull() {
          throw new Error('An oversized upload must not be read.');
        },
      },
      { highWaterMark: 0 },
    );
    await refusal(
      await request('/theme-assets', {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'content-length': String(size) },
        body,
      }),
      413,
      {
        code: 'payload_too_large',
        message: 'This font is over 2 MB. Choose a file of 2 MB or less.',
      },
    );
  }
});

test('font upload streaming stops at the route limit before buffering the rest', async () => {
  const { request } = fixture();
  let sent = false;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent) throw new Error('Read past the font limit.');
        sent = true;
        controller.enqueue(new Uint8Array(MAX_FONT_BYTES + 1));
      },
    },
    { highWaterMark: 0 },
  );
  await refusal(
    await request('/theme-assets', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body,
    }),
    413,
    {
      code: 'payload_too_large',
      message: 'This font is over 2 MB. Choose a file of 2 MB or less.',
    },
  );
});
