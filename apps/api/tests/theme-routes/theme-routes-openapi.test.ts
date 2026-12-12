/** Covers theme routes' session and CSRF checks, local mode and the OpenAPI listing. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { ErrorEnvelope } from '../../src/errors';
import { testApp } from '../helpers/app';
import { deps, fixture, put, refusal, signInMembers } from './theme-routes.test-support';

beforeAll(signInMembers);
afterAll(() => deps.db.close());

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
