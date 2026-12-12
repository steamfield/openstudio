/** Exercises themes through the real accounts guard and shared HTTP error mapping. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { MAX_FONT_BYTES } from '@openstudio/core/theme/files';
import { StoreFullError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import {
  StaleThemeError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import type { ThemeRecord, ThemeStore } from '@openstudio/library/theme-types';
import { createApp } from '../../src/app';
import { ErrorEnvelope } from '../../src/errors';
import { createLogger } from '../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../helpers/accounts';
import { testApp } from '../helpers/app';

const deps = accountsDeps();
let ada: Browser;
let bea: Browser;
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  ada = await signIn(deps, 'ada@example.org');
  bea = await signIn(deps, 'bea@example.org');
});
afterAll(() => deps.db.close());

/** Creates an isolated workspace and sends requests as a signed-in member. */
function fixture(themes: ThemeStore = createMemoryThemeStore()) {
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    themes,
    store: createMemoryStore(),
    folder: '/charts',
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const request = (path: string, init: RequestInit = {}, browser = ada) => {
    const headers = new Headers({
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
      'x-request-id': 'theme-test',
    });
    new Headers(init.headers).forEach((value, name) => {
      headers.set(name, value);
    });
    return app.request(
      `${deps.site.origin}${path.startsWith('/_studio') || path === '/openapi.json' ? path : `/_studio/v1${path}`}`,
      { ...init, headers },
    );
  };
  return { request, themes };
}

/** A valid serialized theme and the metadata the store derives from it. */
function record(id = 'herald', assetIds: string[] = []): ThemeRecord {
  return {
    meta: {
      id,
      name: 'Herald',
      revision: 1,
      updatedAt: 100,
      status: 'ok',
      assetIds,
      editable: true,
    },
    body: JSON.stringify({
      format: 'openstudio-theme',
      version: 1,
      id,
      name: 'Herald',
      config: {},
      footer: { attribution: true },
      fonts: assetIds.map((assetId) => ({
        family: 'Herald Sans',
        weight: '400',
        style: 'normal',
        assetId,
      })),
    }),
  };
}

/** Builds a JSON write without supplying implicit preconditions. */
function put(
  value: unknown = { body: record().body, updatedAt: 100 },
  headers: Record<string, string> = {},
): RequestInit {
  return {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(value),
  };
}

/** Asserts the complete safe error envelope, including stable request attribution. */
async function refusal(
  response: Response,
  status: number,
  error: Omit<ErrorEnvelope['error'], 'requestId'>,
) {
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    status,
    { error: { ...error, requestId: 'theme-test' } },
  ]);
}

const stale = 'This theme was changed in another tab.';
const missingFont = 'This theme uses a font file that is no longer stored. Upload the font again.';
const reserved = 'Built-in themes cannot be changed. Duplicate this one to edit it.';

test('members share theme writes, lists, reads, defaults and conditional deletion', async () => {
  const { request } = fixture();
  const created = await request('/themes/herald', put(undefined, { 'if-none-match': '*' }), bea);
  expect([created.status, await created.json()]).toEqual([200, record().meta]);
  const list = await request('/themes');
  expect([list.status, await list.json()]).toEqual([200, { themes: [record()] }]);
  const get = await request('/themes/herald');
  expect([get.status, await get.json()]).toEqual([200, record()]);
  const initial = await request('/theme-default');
  expect([initial.status, await initial.json()]).toEqual([200, { id: null }]);
  const set = await request('/theme-default', put({ id: 'herald' }), bea);
  expect([set.status, await set.text()]).toEqual([204, '']);
  const read = await request('/theme-default');
  expect([read.status, await read.json()]).toEqual([200, { id: 'herald' }]);
  const remove = await request('/themes/herald', {
    method: 'DELETE',
    headers: { 'if-match': '"1"' },
  });
  expect([remove.status, await remove.text()]).toEqual([204, '']);
  const empty = await request('/themes');
  expect([empty.status, await empty.json()]).toEqual([200, { themes: [] }]);
  const cleared = await request('/theme-default');
  expect([cleared.status, await cleared.json()]).toEqual([200, { id: null }]);
});

test('quoted zero on a missing theme and create-only on an existing theme return current metadata', async () => {
  const { request } = fixture();
  await refusal(await request('/themes/herald', put(undefined, { 'if-match': '"0"' })), 412, {
    code: 'stale_theme',
    message: stale,
    current: null,
  });
  const created = await request('/themes/herald', put());
  expect([created.status, await created.json()]).toEqual([200, record().meta]);
  await refusal(await request('/themes/herald', put(undefined, { 'if-none-match': '*' })), 412, {
    code: 'stale_theme',
    message: stale,
    current: record().meta,
  });
  await refusal(
    await request('/themes/herald', { method: 'DELETE', headers: { 'if-match': '"0"' } }),
    412,
    { code: 'stale_theme', message: stale, current: record().meta },
  );
  const overwrite = await request('/themes/herald', put());
  expect([overwrite.status, await overwrite.json()]).toEqual([
    200,
    { ...record().meta, revision: 2 },
  ]);
  const accepted = await request('/themes/herald', put(undefined, { 'if-match': '"2"' }));
  expect([accepted.status, await accepted.json()]).toEqual([
    200,
    { ...record().meta, revision: 3 },
  ]);
});

const invalidHeaders: { headers: Record<string, string>; path: string; message: string }[] = [
  {
    headers: { 'if-match': '"1"', 'if-none-match': '*' },
    path: 'header.if-none-match',
    message: 'Use either If-Match or If-None-Match, not both.',
  },
  ...['"x"', '*', '"-1"', '"1.5"', '"9007199254740992"'].map((match) => ({
    headers: { 'if-match': match },
    path: 'header.if-match',
    message: 'Expected a quoted revision such as "3".',
  })),
  {
    headers: { 'if-none-match': '"1"' },
    path: 'header.if-none-match',
    message: 'Expected * to create a new theme.',
  },
];
for (const { headers, path, message } of invalidHeaders) {
  test(`refuses malformed put preconditions ${JSON.stringify(headers)}`, async () => {
    const { request } = fixture();
    await refusal(await request('/themes/herald', put(undefined, headers)), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [{ path, message }],
    });
  });
}
for (const match of ['*', '"x"', '"-1"', '"1.5"']) {
  test(`refuses malformed delete precondition ${match}`, async () => {
    const { request } = fixture();
    await refusal(
      await request('/themes/herald', { method: 'DELETE', headers: { 'if-match': match } }),
      400,
      {
        code: 'bad_request',
        message: 'Invalid request.',
        issues: [{ path: 'header.if-match', message: 'Expected a quoted revision such as "3".' }],
      },
    );
  });
}

test('missing theme reads and deletes carry the requested id', async () => {
  const { request } = fixture();
  for (const method of ['GET', 'DELETE'])
    await refusal(await request('/themes/missing', { method }), 404, {
      code: 'theme_not_found',
      message: 'There is no theme missing.',
      id: 'missing',
    });
});

test('built-in theme puts and deletes are 409 and never a CSRF refusal', async () => {
  const { request } = fixture();
  await refusal(
    await request('/themes/clarity', put({ body: record('clarity').body, updatedAt: 100 })),
    409,
    { code: 'theme_not_allowed', message: reserved },
  );
  await refusal(await request('/themes/clarity', { method: 'DELETE' }), 409, {
    code: 'theme_not_allowed',
    message: reserved,
  });
});

test('invalid serialized themes use invalid_theme rather than unprocessable', async () => {
  const { request } = fixture();
  await refusal(await request('/themes/herald', put({ body: '{broken', updatedAt: 100 })), 422, {
    code: 'invalid_theme',
    message: 'This theme is not valid JSON. Check the file and try again.',
  });
});

test('missing font references include all missing asset ids', async () => {
  const { request } = fixture();
  await refusal(
    await request(
      '/themes/herald',
      put({ body: record('herald', ['missing-a', 'missing-b']).body, updatedAt: 100 }),
    ),
    404,
    { code: 'theme_asset_missing', message: missingFont, assetIds: ['missing-a', 'missing-b'] },
  );
});

const invalidWrites: [unknown, NonNullable<ErrorEnvelope['error']['issues']>][] = [
  [
    { body: record().body, updatedAt: '1' },
    [{ path: 'json.updatedAt', message: 'Invalid input: expected number, received string' }],
  ],
  [
    { body: record().body, updatedAt: Number.NaN },
    [{ path: 'json.updatedAt', message: 'Invalid input: expected number, received null' }],
  ],
  [
    { body: record().body, updatedAt: 100, extra: true },
    [{ path: 'json', message: 'Unrecognized key: "extra"' }],
  ],
];
for (const [value, issues] of invalidWrites) {
  test(`rejects invalid theme write fields ${JSON.stringify(value)}`, async () => {
    const { request } = fixture();
    await refusal(await request('/themes/herald', put(value)), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues,
    });
  });
}

test('missing JSON bodies and incorrect media types have defined refusals', async () => {
  const { request } = fixture();
  for (const path of ['/themes/herald', '/theme-default']) {
    await refusal(
      await request(path, { method: 'PUT', headers: { 'content-type': 'application/json' } }),
      400,
      { code: 'bad_request', message: 'Invalid request.' },
    );
    await refusal(
      await request(path, { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: '{}' }),
      415,
      { code: 'unsupported_media_type', message: 'Expected a JSON body.' },
    );
  }
});

const invalidDefaults: [unknown, NonNullable<ErrorEnvelope['error']['issues']>][] = [
  [
    { id: 'Bad' },
    [{ path: 'json.id', message: 'Invalid string: must match pattern /^[a-z0-9-]{1,100}$/' }],
  ],
  [{ id: null, extra: true }, [{ path: 'json', message: 'Unrecognized key: "extra"' }]],
];
for (const [value, issues] of invalidDefaults) {
  test(`rejects invalid default body ${JSON.stringify(value)}`, async () => {
    const { request } = fixture();
    await refusal(await request('/theme-default', put(value)), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues,
    });
  });
}

test('list and default reject unknown query keys', async () => {
  const { request } = fixture();
  for (const path of ['/themes', '/theme-default'])
    await refusal(await request(`${path}?extra=1`), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [{ path: 'query', message: 'Unrecognized key: "extra"' }],
    });
});

for (const id of ['CLARITY', 'a b', 'a'.repeat(101)]) {
  test(`rejects malformed theme id ${id} before any store method`, async () => {
    const fail = async (): Promise<never> => {
      throw new Error('Store must not be accessed');
    };
    const { request } = fixture({
      kind: 'memory',
      list: fail,
      get: fail,
      put: fail,
      delete: fail,
      getDefaultId: fail,
      setDefaultId: fail,
      putAsset: fail,
      getAsset: fail,
    });
    const encoded = encodeURIComponent(id);
    for (const method of ['GET', 'PUT', 'DELETE'])
      await refusal(
        await request(`/themes/${encoded}`, method === 'PUT' ? put() : { method }),
        404,
        { code: 'theme_not_found', message: `There is no theme ${id}.`, id },
      );
  });
}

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

test('theme routes require a session and CSRF before mutations', async () => {
  const { request } = fixture();
  await refusal(await request('/themes', { headers: { cookie: '' } }), 401, {
    code: 'signed_out',
    message: 'Signed out. Sign in again to save.',
  });
  await refusal(
    await request('/themes/herald', put(undefined, { 'x-openstudio-token': '' })),
    403,
    { code: 'csrf', message: 'This page is out of date. Reload it and try again.' },
  );
});

test('local mode does not mount the theme routes', async () => {
  const local = await testApp().app.request('/_studio/v1/themes');
  expect([local.status, ErrorEnvelope.parse(await local.json())]).toEqual([
    404,
    { error: { code: 'not_found', message: 'Resource not found.', requestId: expect.any(String) } },
  ]);
});

test('accounts OpenAPI lists all eight theme operations with their path parameters', async () => {
  const { request } = fixture();
  const response = await request('/openapi.json');
  const doc: {
    paths: Record<
      string,
      Record<
        string,
        {
          operationId: string;
          parameters?: { in: string; name: string; required: boolean; schema: unknown }[];
        }
      >
    >;
  } = await response.json();
  expect([
    response.status,
    Object.fromEntries(
      Object.entries(doc.paths)
        .filter(([path]) => path.startsWith('/_studio/v1/theme'))
        .map(([path, methods]) => [
          path,
          Object.fromEntries(
            Object.entries(methods).map(([method, op]) => [method, op.operationId]),
          ),
        ]),
    ),
  ]).toEqual([
    200,
    {
      '/_studio/v1/themes': { get: 'listThemes' },
      '/_studio/v1/themes/{id}': { get: 'getTheme', put: 'putTheme', delete: 'deleteTheme' },
      '/_studio/v1/theme-default': { get: 'getThemeDefault', put: 'putThemeDefault' },
      '/_studio/v1/theme-assets': { post: 'putThemeAsset' },
      '/_studio/v1/theme-assets/{id}': { get: 'getThemeAsset' },
    },
  ]);
  expect(
    Object.fromEntries(
      [
        ['/themes/{id}', 'get'],
        ['/themes/{id}', 'put'],
        ['/themes/{id}', 'delete'],
        ['/theme-assets/{id}', 'get'],
      ].map(([path, method]) => [
        `${method} ${path}`,
        doc.paths[`/_studio/v1${path}`][method].parameters?.filter((param) => param.in === 'path'),
      ]),
    ),
  ).toEqual({
    'get /themes/{id}': [
      {
        in: 'path',
        name: 'id',
        required: true,
        schema: { type: 'string', pattern: '^[a-z0-9-]{1,100}$' },
      },
    ],
    'put /themes/{id}': [
      {
        in: 'path',
        name: 'id',
        required: true,
        schema: { type: 'string', pattern: '^[a-z0-9-]{1,100}$' },
      },
    ],
    'delete /themes/{id}': [
      {
        in: 'path',
        name: 'id',
        required: true,
        schema: { type: 'string', pattern: '^[a-z0-9-]{1,100}$' },
      },
    ],
    'get /theme-assets/{id}': [
      {
        in: 'path',
        name: 'id',
        required: true,
        schema: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    ],
  });
});

const fullRoutes: [string, RequestInit, 'put' | 'delete' | 'setDefaultId' | 'putAsset'][] = [
  ['/themes/herald', put(), 'put'],
  ['/themes/herald', { method: 'DELETE' }, 'delete'],
  ['/theme-default', put({ id: null }), 'setDefaultId'],
  ['/theme-assets', { method: 'POST', body: 'abc' }, 'putAsset'],
];
for (const [path, init, override] of fullRoutes) {
  test(`store-full refusal on ${override} is 507`, async () => {
    const full = async (): Promise<never> => {
      throw new StoreFullError('No room for themes.');
    };
    const { request } = fixture({ ...createMemoryThemeStore(), [override]: full });
    await refusal(await request(path, init), 507, {
      code: 'insufficient_storage',
      message: 'No room for themes.',
    });
  });
}

test('declared store-only not-found and default policy refusals keep their typed envelopes', async () => {
  const { request } = fixture({
    ...createMemoryThemeStore(),
    put: async () => {
      throw new ThemeNotFoundError('herald');
    },
    setDefaultId: async () => {
      throw new ThemeNotAllowedError('Workspace default is read-only.');
    },
  });
  await refusal(await request('/themes/herald', put()), 404, {
    code: 'theme_not_found',
    message: 'There is no theme herald.',
    id: 'herald',
  });
  await refusal(await request('/theme-default', put({ id: null })), 409, {
    code: 'theme_not_allowed',
    message: 'Workspace default is read-only.',
  });
});

test('unconditional stale theme refusals are always 412', async () => {
  const { request } = fixture({
    ...createMemoryThemeStore(),
    put: async () => {
      throw new StaleThemeError(stale, null);
    },
  });
  await refusal(await request('/themes/herald', put()), 412, {
    code: 'stale_theme',
    message: stale,
    current: null,
  });
});

test('dot-dot paths normalize before routing and never access the theme store', async () => {
  const fail = async (): Promise<never> => {
    throw new Error('Store must not be accessed');
  };
  const { request } = fixture({
    kind: 'memory',
    list: fail,
    get: fail,
    put: fail,
    delete: fail,
    getDefaultId: fail,
    setDefaultId: fail,
    putAsset: fail,
    getAsset: fail,
  });
  for (const resource of ['themes', 'theme-assets'])
    for (const method of ['GET', 'PUT', 'DELETE'])
      await refusal(await request(`/${resource}/..`, { method }), 404, {
        code: 'not_found',
        message: 'Resource not found.',
      });
});

test('literal NaN JSON and missing body fields are refused without storage access', async () => {
  const fail = async (): Promise<never> => {
    throw new Error('Store must not be accessed');
  };
  const { request } = fixture({ ...createMemoryThemeStore(), put: fail });
  await refusal(
    await request('/themes/herald', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: '{"body":"{}","updatedAt":NaN}',
    }),
    400,
    { code: 'bad_request', message: 'Invalid request.' },
  );
  await refusal(await request('/themes/herald', put({ updatedAt: 100 })), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [{ path: 'json.body', message: 'Invalid input: expected string, received undefined' }],
  });
});

test('delete rejects create-only and conflicting precondition headers', async () => {
  const { request } = fixture();
  const cases: Record<string, string>[] = [
    { 'if-none-match': '*' },
    { 'if-none-match': '*', 'if-match': '"0"' },
  ];
  for (const headers of cases)
    await refusal(await request('/themes/herald', { method: 'DELETE', headers }), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [
        {
          path: 'header.if-none-match',
          message: 'If-None-Match is not supported when deleting a theme.',
        },
      ],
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

test('theme writes accept 2 MiB of UTF-8 and refuse larger serialized bodies with a theme sentence', async () => {
  const { request } = fixture();
  const atLimit = record().body.padEnd(2 * 1024 * 1024, ' ');
  const accepted = await request('/themes/herald', put({ body: atLimit, updatedAt: 100 }));
  expect([accepted.status, await accepted.json()]).toEqual([200, record().meta]);
  for (const body of [
    `${atLimit} `,
    JSON.stringify({ ...JSON.parse(record().body), name: 'é'.repeat(1024 * 1024) }),
  ])
    await refusal(await request('/themes/herald', put({ body, updatedAt: 100 })), 413, {
      code: 'payload_too_large',
      message: 'This theme is over 2 MB. Choose a theme of 2 MB or less.',
    });
});

test('the workspace default stores a well-formed id even without a stored theme', async () => {
  const { request } = fixture();
  const written = await request('/theme-default', put({ id: 'not-created' }));
  const read = await request('/theme-default');
  const themes = await request('/themes');
  expect([
    written.status,
    await written.text(),
    read.status,
    await read.json(),
    themes.status,
    await themes.json(),
  ]).toEqual([204, '', 200, { id: 'not-created' }, 200, { themes: [] }]);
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
