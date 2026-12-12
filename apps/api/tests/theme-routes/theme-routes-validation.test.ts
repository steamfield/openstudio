/** Covers theme route refusals: ids, bodies, headers, store errors and size limits. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { StoreFullError } from '@openstudio/library/errors';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { ThemeNotAllowedError, ThemeNotFoundError } from '@openstudio/library/theme-errors';
import type { ErrorEnvelope } from '../../src/errors';
import {
  deps,
  fixture,
  missingFont,
  put,
  record,
  refusal,
  reserved,
  signInMembers,
} from './theme-routes.test-support';

beforeAll(signInMembers);
afterAll(() => deps.db.close());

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
