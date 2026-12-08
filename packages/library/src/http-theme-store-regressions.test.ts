/** Pins typed theme refusals and non-writing methods at the HTTP boundary. */
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { expect, it } from 'vitest';
import { StoreFullError, StoreUnavailableError } from './errors';
import { createHttpThemeStore } from './http-theme-store';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from './theme-errors';
import type { ThemeRecord } from './theme-types';

const base = 'https://studio.example.org';
const token = { currentToken: () => 'csrf', refreshToken: async () => null };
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
  const store = createHttpThemeStore(base, {
    token,
    fetch: async (url, init) => {
      requests.push({
        url: String(url),
        method: init?.method,
        headers: Object.fromEntries(new Headers(init?.headers)),
        body:
          init?.body instanceof Blob
            ? [...new Uint8Array(await init.body.arrayBuffer())]
            : init?.body,
      });
      const response = responses.shift();
      if (!response) throw new Error('Unexpected request');
      return response;
    },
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
    method: undefined,
    headers: { 'x-openstudio-token': 'csrf' },
    body: undefined,
  });
  expect(requests).toEqual([
    get('/themes'),
    get('/themes/herald'),
    get('/theme-default'),
    {
      url: `${base}/_studio/v1/theme-default`,
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: base, 'x-openstudio-token': 'csrf' },
      body: '{"id":"herald"}',
    },
    get('/theme-default'),
    {
      url: `${base}/_studio/v1/theme-assets`,
      method: 'POST',
      headers: {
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
  const store = createHttpThemeStore(base, {
    token,
    fetch: async (url) => {
      requests.push(String(url));
      return Response.json(
        {
          error: String(url).includes('/themes/')
            ? { code: 'theme_not_found', message: 'There is no theme absent.', id: 'absent' }
            : { code: 'theme_asset_missing', message: 'Missing font.', assetIds: ['absent'] },
        },
        { status: 404 },
      );
    },
  });
  expect(await store.get('absent')).toBeNull();
  expect(await store.getAsset('absent')).toBeNull();
  expect(requests).toEqual([
    `${base}/_studio/v1/themes/absent`,
    `${base}/_studio/v1/theme-assets/absent`,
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
])('rebuilds typed theme write refusal %s %j without credential refresh', async (status, error, ErrorClass) => {
  const requests: string[] = [];
  const store = createHttpThemeStore(base, {
    token: {
      ...token,
      refreshToken: async () => {
        requests.push('refresh');
        return 'fresh';
      },
    },
    fetch: async (url) => {
      requests.push(String(url));
      return Response.json({ error }, { status });
    },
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
});

it('preserves unexpected get and asset errors instead of returning missing', async () => {
  const requests: string[] = [];
  const store = createHttpThemeStore(base, {
    token,
    fetch: async (url) => {
      requests.push(String(url));
      return Response.json(
        { error: { code: 'internal', message: 'Private sentence' } },
        { status: 500 },
      );
    },
  });
  for (const read of [() => store.get('herald'), () => store.getAsset('font')]) {
    const result = await read().catch((error: unknown) => error);
    expect(result).toBeInstanceOf(StoreUnavailableError);
    expect(result).toHaveProperty(
      'message',
      'OpenStudio could not complete the request. Try again, or reload the page.',
    );
  }
  expect(requests).toEqual([
    `${base}/_studio/v1/themes/herald`,
    `${base}/_studio/v1/theme-assets/font`,
  ]);
});
