/** Checks theme request snapshots and credential recovery at the HTTP boundary. */
import { network } from '@openstudio/test-network/node';
import { readStudioRequest, studioRoute } from '@openstudio/test-network/studio';
import { expect, it } from 'vitest';
import { ForbiddenError, SignedOutError, StoreUnavailableError } from './errors';
import { createHttpThemeStore } from './http-theme-store';
import type { StoreToken } from './served-request';
import type { ThemeRecord } from './theme-types';

// Deliberately opaque wire body: the HTTP adapter snapshots and forwards bytes without parsing a theme.
const input: ThemeRecord = {
  meta: {
    id: 'herald',
    name: 'Herald',
    revision: 0,
    updatedAt: 100,
    status: 'ok',
    assetIds: [],
    editable: true,
  },
  body: '{"theme":"original"}',
};
const meta = { ...input.meta, revision: 1 };
const token: StoreToken = { currentToken: () => 'csrf', refreshToken: async () => null };
const base = 'https://studio.example.org';

it.each(['json', 'non-JSON'])(
  'refreshes and retries a %s CSRF refusal once with the same put snapshot',
  async (kind) => {
    let current = 'expired';
    const requests: unknown[] = [];
    const refreshes: string[] = [];
    network.use(
      studioRoute(base, async ({ request }) => {
        const headers = request.headers;
        requests.push(await readStudioRequest(request));
        if (headers.get('x-openstudio-token') === 'expired')
          return kind === 'json'
            ? Response.json({ error: { code: 'csrf' } }, { status: 403 })
            : new Response('outdated', { status: 403 });
        return Response.json(meta);
      }),
    );
    const store = createHttpThemeStore(base, {
      token: {
        currentToken: () => current,
        async refreshToken(rejected) {
          refreshes.push(rejected);
          current = 'fresh';
          return current;
        },
      },
      fetch: globalThis.fetch,
    });
    expect(await store.put(input, { expectedRevision: null })).toEqual(meta);
    expect({ requests, refreshes }).toEqual({
      requests: ['expired', 'fresh'].map((credential) => ({
        url: `${base}/_studio/v1/themes/herald`,
        method: 'PUT',
        headers: {
          accept: '*/*',
          'content-type': 'application/json',
          'if-none-match': '*',
          'cache-control': 'no-cache',
          pragma: 'no-cache',
          origin: base,
          'x-openstudio-token': credential,
        },
        body: JSON.stringify({ body: input.body, updatedAt: 100 }),
      })),
      refreshes: ['expired'],
    });
  },
);

it('stops after one unsuccessful CSRF refresh', async () => {
  const requests: string[] = [];
  let current = 'expired';
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(request.headers.get('x-openstudio-token') ?? 'missing');
      return Response.json({ error: { code: 'csrf' } }, { status: 403 });
    }),
  );
  const store = createHttpThemeStore(base, {
    token: {
      currentToken: () => current,
      refreshToken: async () => {
        current = 'fresh';
        return current;
      },
    },
    fetch: globalThis.fetch,
  });
  await expect(store.put(input)).rejects.toThrow(
    'OpenStudio could not reconnect. Start it again, then reload the page.',
  );
  expect(requests).toEqual(['expired', 'fresh']);
});

it.each([
  [401, 'signed_out', SignedOutError, 'Signed out. Sign in again to save.'],
  [403, 'forbidden', ForbiddenError, 'Your role does not allow this.'],
])(
  'propagates %s access refusals without refreshing',
  async (status, code, ErrorClass, message) => {
    const events: string[] = [];
    network.use(
      studioRoute(base, async ({ request }) => {
        events.push(request.url);
        return Response.json({ error: { code, message } }, { status });
      }),
    );
    const store = createHttpThemeStore(base, {
      token: {
        currentToken: () => 'csrf',
        refreshToken: async () => {
          events.push('refresh');
          return 'new';
        },
      },
      fetch: globalThis.fetch,
    });
    const error = await store.list().catch((error: unknown) => error);
    expect(error).toBeInstanceOf(ErrorClass);
    expect(error).toHaveProperty('message', message);
    expect(events).toEqual([`${base}/_studio/v1/themes`]);
  },
);

it.each([
  '<html>proxy</html>',
  'null',
  '{}',
  '{"themes":{}}',
  '{"themes":[{}]}',
  '{"themes":[{"body":"x","meta":{"id":"a"}}]}',
])('refuses malformed theme list %s with the theme-list sentence', async (body) => {
  const requests: string[] = [];
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(request.url);
      return new Response(body);
    }),
  );
  const store = createHttpThemeStore(base, {
    token,
    fetch: globalThis.fetch,
  });
  const error = await store.list().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect(error).toHaveProperty(
    'message',
    'OpenStudio could not read the theme list. Reload the page and try again.',
  );
  expect(requests).toEqual([`${base}/_studio/v1/themes`]);
});

it('snapshots put before awaiting and sends no precondition for undefined', async () => {
  const requests: unknown[] = [];
  network.use(
    studioRoute(base, async ({ request }) => {
      await Promise.resolve();
      requests.push(await readStudioRequest(request));
      return Response.json(meta);
    }),
  );
  const store = createHttpThemeStore(base, {
    token,
    fetch: globalThis.fetch,
  });
  const record = structuredClone(input);
  const write = store.put(record);
  record.meta.id = 'changed';
  record.meta.updatedAt = 999;
  record.body = 'changed';
  expect(await write).toEqual(meta);
  expect(requests).toEqual([
    {
      url: `${base}/_studio/v1/themes/herald`,
      method: 'PUT',
      headers: {
        accept: '*/*',
        'content-type': 'application/json',
        origin: base,
        'x-openstudio-token': 'csrf',
      },
      body: JSON.stringify({ body: input.body, updatedAt: 100 }),
    },
  ]);
});

it('sends quoted revisions on put and delete and omits an unspecified delete revision', async () => {
  const requests: unknown[] = [];
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(await readStudioRequest(request));
      return request.method === 'PUT' ? Response.json(meta) : new Response(null, { status: 204 });
    }),
  );
  const store = createHttpThemeStore(`${base}/`, {
    token,
    fetch: globalThis.fetch,
  });
  expect(await store.put(input, { expectedRevision: 0 })).toEqual(meta);
  await store.delete('other', { expectedRevision: 1 });
  await store.delete('herald');
  expect(requests).toEqual([
    {
      url: `${base}/_studio/v1/themes/herald`,
      method: 'PUT',
      headers: {
        accept: '*/*',
        'content-type': 'application/json',
        'if-match': '"0"',
        'cache-control': 'no-cache',
        pragma: 'no-cache',
        origin: base,
        'x-openstudio-token': 'csrf',
      },
      body: JSON.stringify({ body: input.body, updatedAt: 100 }),
    },
    {
      url: `${base}/_studio/v1/themes/other`,
      method: 'DELETE',
      headers: {
        accept: '*/*',
        'if-match': '"1"',
        'cache-control': 'no-cache',
        pragma: 'no-cache',
        origin: base,
        'x-openstudio-token': 'csrf',
      },
      body: undefined,
    },
    {
      url: `${base}/_studio/v1/themes/herald`,
      method: 'DELETE',
      headers: { accept: '*/*', origin: base, 'x-openstudio-token': 'csrf' },
      body: undefined,
    },
  ]);
});
