/** Pins typed theme refusals and non-writing methods at the HTTP boundary. */
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { network } from '@openstudio/test-network/node';
import { readStudioRequest, studioRoute } from '@openstudio/test-network/studio';
import { expect, it } from 'vitest';
import { StoreFullError, StoreUnavailableError } from './errors';
import { createHttpThemeStore } from './http-theme-store';
import { createMemoryThemeStore } from './memory-theme-store';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from './theme-errors';
import type { ThemeRecord } from './theme-types';

const base = 'https://studio.example.org';
const token = { currentToken: () => 'csrf', refreshToken: async () => null };
// Deliberately opaque wire body: the HTTP adapter snapshots and forwards bytes without parsing a theme.
const record: ThemeRecord = {
  meta: {
    id: 'herald',
    name: 'Herald',
    revision: 1,
    updatedAt: 100,
    status: 'ok',
    assetIds: [],
    editable: true,
  },
  body: '{"theme":"original"}',
};

it('reads complete lists, themes, defaults and binary assets and sends default and upload bodies in order', async () => {
  const requests: unknown[] = [];
  const assetId = 'a'.repeat(64);
  const responses = [
    Response.json({ themes: [record] }),
    Response.json(record),
    Response.json({ id: null }),
    new Response(null, { status: 204 }),
    Response.json({ id: 'herald' }),
    Response.json({ id: assetId }),
    new Response(new Uint8Array([0, 255, 97])),
  ];
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(await readStudioRequest(request));
      const response = responses.shift();
      if (!response) throw new Error('Unexpected request');
      return response;
    }),
  );
  const store = createHttpThemeStore(base, {
    token,
    fetch: globalThis.fetch,
  });
  expect(await store.list()).toEqual([record]);
  expect(await store.get('herald')).toEqual(record);
  expect(await store.getDefaultId()).toBeNull();
  await store.setDefaultId('herald');
  expect(await store.getDefaultId()).toBe('herald');
  expect(await store.putAsset(new Blob([new Uint8Array([0, 255, 97])]))).toBe(assetId);
  expect(await (await store.getAsset(assetId))?.arrayBuffer()).toEqual(
    new Uint8Array([0, 255, 97]).buffer,
  );
  const get = (path: string) => ({
    url: `${base}/_studio/v1${path}`,
    method: 'GET',
    headers: { accept: '*/*', 'x-openstudio-token': 'csrf' },
    body: undefined,
  });
  expect(requests).toEqual([
    get('/themes'),
    get('/themes/herald'),
    get('/theme-default'),
    {
      url: `${base}/_studio/v1/theme-default`,
      method: 'PUT',
      headers: {
        accept: '*/*',
        'content-type': 'application/json',
        origin: base,
        'x-openstudio-token': 'csrf',
      },
      body: '{"id":"herald"}',
    },
    get('/theme-default'),
    {
      url: `${base}/_studio/v1/theme-assets`,
      method: 'POST',
      headers: {
        accept: '*/*',
        'content-type': 'application/octet-stream',
        origin: base,
        'x-openstudio-token': 'csrf',
      },
      body: [0, 255, 97],
    },
    get(`/theme-assets/${assetId}`),
  ]);
});

it('maps only typed missing themes and assets to null', async () => {
  const requests: string[] = [];
  const assetId = 'b'.repeat(64);
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(request.url);
      return Response.json(
        {
          error: request.url.includes('/themes/')
            ? { code: 'theme_not_found', message: 'There is no theme absent.', id: 'absent' }
            : { code: 'theme_asset_missing', message: 'Missing font.', assetIds: [assetId] },
        },
        { status: 404 },
      );
    }),
  );
  const store = createHttpThemeStore(base, {
    token,
    fetch: globalThis.fetch,
  });
  expect(await store.get('absent')).toBeNull();
  expect(await store.getAsset(assetId)).toBeNull();
  expect(requests).toEqual([
    `${base}/_studio/v1/themes/absent`,
    `${base}/_studio/v1/theme-assets/${assetId}`,
  ]);
});

it.each([
  [
    404,
    { code: 'theme_not_found', message: 'There is no theme herald.', id: 'herald' },
    ThemeNotFoundError,
  ],
  [
    404,
    {
      code: 'theme_asset_missing',
      message: 'This theme uses a font file that is no longer stored. Upload the font again.',
      assetIds: ['font-a', 'font-b'],
    },
    ThemeAssetMissingError,
  ],
  [
    409,
    {
      code: 'theme_not_allowed',
      message: 'Built-in themes cannot be changed. Duplicate this one to edit it.',
    },
    ThemeNotAllowedError,
  ],
  [
    412,
    {
      code: 'stale_theme',
      message: 'This theme was changed in another tab.',
      current: record.meta,
    },
    StaleThemeError,
  ],
  [422, { code: 'invalid_theme', message: 'Theme cannot be read.' }, ThemeFormatError],
  [507, { code: 'insufficient_storage', message: 'No room for themes.' }, StoreFullError],
])(
  'rebuilds typed theme write refusal %s %j without credential refresh',
  async (status, error, ErrorClass) => {
    const requests: string[] = [];
    network.use(
      studioRoute(base, async ({ request }) => {
        requests.push(request.url);
        return Response.json({ error }, { status });
      }),
    );
    const store = createHttpThemeStore(base, {
      token: {
        ...token,
        refreshToken: async () => {
          requests.push('refresh');
          return 'fresh';
        },
      },
      fetch: globalThis.fetch,
    });
    const result = await store.put(record).catch((error: unknown) => error);
    expect(result).toBeInstanceOf(ErrorClass);
    expect(result).toMatchObject({
      message: error.message,
      ...('current' in error ? { current: error.current } : {}),
      ...('assetIds' in error ? { assetIds: error.assetIds } : {}),
      ...('id' in error ? { id: error.id } : {}),
    });
    expect(requests).toEqual([`${base}/_studio/v1/themes/herald`]);
  },
);

it('preserves unexpected get and asset errors instead of returning missing', async () => {
  const requests: string[] = [];
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(request.url);
      return Response.json(
        { error: { code: 'internal', message: 'Private sentence' } },
        { status: 500 },
      );
    }),
  );
  const store = createHttpThemeStore(base, {
    token,
    fetch: globalThis.fetch,
  });
  for (const read of [() => store.get('herald'), () => store.getAsset('f'.repeat(64))]) {
    const result = await read().catch((error: unknown) => error);
    expect(result).toBeInstanceOf(StoreUnavailableError);
    expect(result).toHaveProperty(
      'message',
      'OpenStudio could not complete the request. Try again, or reload the page.',
    );
  }
  expect(requests).toEqual([
    `${base}/_studio/v1/themes/herald`,
    `${base}/_studio/v1/theme-assets/${'f'.repeat(64)}`,
  ]);
});

it.each(['.', '..', '%2e%2e'])(
  'handles invalid id %s locally with typed read and write refusals',
  async (id) => {
    const requests: string[] = [];
    const memory = createMemoryThemeStore();
    network.use(
      studioRoute(base, async ({ request }) => {
        requests.push(request.url);
        return Response.json({ unexpected: 'network request' });
      }),
    );
    const store = createHttpThemeStore(base, {
      token,
      fetch: globalThis.fetch,
    });
    expect(await store.get(id)).toEqual(await memory.get(id));
    expect(await store.getAsset(id)).toEqual(await memory.getAsset(id));
    const deleting = await store.delete(id).catch((error: unknown) => error);
    expect(deleting).toBeInstanceOf(ThemeNotFoundError);
    expect(deleting).toEqual(await memory.delete(id).catch((error: unknown) => error));
    expect(deleting).toHaveProperty('id', id);
    const input = {
      ...record,
      meta: { ...record.meta, id },
      body: JSON.stringify({
        format: 'openstudio-theme',
        version: 1,
        id,
        name: 'Herald',
        config: {},
        fonts: [],
        footer: { attribution: true },
      }),
    };
    const writing = await store.put(input).catch((error: unknown) => error);
    expect(writing).toBeInstanceOf(ThemeFormatError);
    expect(writing).toEqual(
      new ThemeFormatError(
        'Theme ids can be at most 100 characters: lowercase letters, digits and hyphens.',
      ),
    );
    expect(writing).toHaveProperty(
      'message',
      'Theme ids can be at most 100 characters: lowercase letters, digits and hyphens.',
    );
    expect(requests).toEqual([]);
  },
);

const malformedResponses: {
  method: 'get' | 'put' | 'getDefaultId' | 'putAsset';
  body: unknown;
  resource: string;
}[] = [
  {
    method: 'get',
    body: { meta: { ...record.meta, updatedAt: '100' }, body: record.body },
    resource: 'theme',
  },
  { method: 'put', body: { ...record.meta, editable: 0 }, resource: 'theme metadata' },
  { method: 'getDefaultId', body: { id: 1 }, resource: 'default theme' },
  { method: 'putAsset', body: { id: null }, resource: 'font asset id' },
  { method: 'putAsset', body: { id: 'not-a-sha256' }, resource: 'font asset id' },
];
it.each(malformedResponses)(
  'refuses malformed $method responses with a storage refusal',
  async ({ method, body, resource }) => {
    const requests: string[] = [];
    network.use(
      studioRoute(base, async ({ request }) => {
        requests.push(request.url);
        return Response.json(body);
      }),
    );
    const store = createHttpThemeStore(base, {
      token,
      fetch: globalThis.fetch,
    });
    const action = () => {
      switch (method) {
        case 'get':
          return store.get('herald');
        case 'put':
          return store.put(record);
        case 'getDefaultId':
          return store.getDefaultId();
        case 'putAsset':
          return store.putAsset(new Blob(['font']));
      }
    };
    const error: unknown = await action().catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StoreUnavailableError);
    if (!(error instanceof StoreUnavailableError)) throw error;
    expect({ message: error.message, cause: error.cause }).toEqual({
      message: `OpenStudio could not read the ${resource}. Reload the page and try again.`,
      cause: { status: 200, body },
    });
    expect(requests).toEqual([
      `${base}/_studio/v1${method === 'getDefaultId' ? '/theme-default' : method === 'putAsset' ? '/theme-assets' : '/themes/herald'}`,
    ]);
  },
);

it('refuses a 150-character theme id before sending a request', async () => {
  const requests: string[] = [];
  network.use(
    studioRoute(base, async ({ request }) => {
      requests.push(request.url);
      return Response.json(record.meta);
    }),
  );
  const store = createHttpThemeStore(base, {
    token,
    fetch: globalThis.fetch,
  });
  const id = 'a'.repeat(150);
  const input = {
    meta: { ...record.meta, id },
    body: JSON.stringify({
      format: 'openstudio-theme',
      version: 1,
      id,
      name: 'Herald',
      config: {},
      fonts: [],
      footer: { attribution: true },
    }),
  };
  await expect(store.put(input)).rejects.toEqual(
    new ThemeFormatError(
      'Theme ids can be at most 100 characters: lowercase letters, digits and hyphens.',
    ),
  );
  expect(requests).toEqual([]);
});
