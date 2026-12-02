import { expect, it } from 'bun:test';
import { ErrorEnvelope } from '../src/errors';
import { jsonBody, testApp } from './helpers/app';

const path = '/_studio/v1/presence';
const report = { tab: 'tab-1', chart: 'chart-1', visible: true };
const put = (body: unknown): RequestInit => ({ ...jsonBody(body), method: 'PUT' });

it('accepts visible, hidden and cleared presence with an empty 204 response', async () => {
  const { app } = testApp();
  const responses = [];
  for (const body of [report, { ...report, visible: false }, { ...report, chart: null }]) {
    const response = await app.request(path, put(body));
    responses.push([response.status, await response.text()]);
  }
  expect(responses).toEqual([
    [204, ''],
    [204, ''],
    [204, ''],
  ]);
});

it.each([
  ['missing tab', { chart: 'chart-1', visible: true }, 'json.tab'],
  ['wrong tab type', { ...report, tab: 1 }, 'json.tab'],
  ['missing chart', { tab: 'tab-1', visible: true }, 'json.chart'],
  ['wrong chart type', { ...report, chart: {} }, 'json.chart'],
  ['missing visibility', { tab: 'tab-1', chart: null }, 'json.visible'],
  ['wrong visibility type', { ...report, visible: 'true' }, 'json.visible'],
  ['unknown field', { ...report, extra: true }, 'json'],
])('refuses a presence report with %s', async (_, body, issuePath) => {
  const { app } = testApp();
  const response = await app.request(path, put(body));
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    400,
    {
      error: {
        code: 'bad_request',
        message: 'Invalid request.',
        requestId: response.headers.get('x-request-id') ?? '',
        issues: [{ path: issuePath, message: expect.any(String) }],
      },
    },
  ]);
});

it('refuses unknown query keys', async () => {
  const { app } = testApp();
  const response = await app.request(`${path}?extra=1`, put(report));
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    400,
    {
      error: {
        code: 'bad_request',
        message: 'Invalid request.',
        requestId: response.headers.get('x-request-id') ?? '',
        issues: [{ path: 'query', message: expect.any(String) }],
      },
    },
  ]);
});

it('requires the local token, matching Origin and loopback Host', async () => {
  const { app } = testApp();
  const results = [];
  for (const headers of [
    { 'x-openstudio-token': '' },
    { 'x-openstudio-token': 'wrong' },
    { origin: '' },
    { origin: 'http://elsewhere.example' },
    { host: 'elsewhere.example' },
  ]) {
    // testApp supplies a loopback Host, so use the app fetch interface for guard probes.
    const response = await app.fetch(
      new Request(`http://127.0.0.1${path}`, {
        ...put(report),
        headers: {
          'content-type': 'application/json',
          'x-openstudio-token': 'test-token',
          origin: 'http://127.0.0.1',
          host: '127.0.0.1',
          ...headers,
        },
      }),
    );
    results.push([response.status, await response.text()]);
  }
  expect(results).toEqual([
    [403, ''],
    [403, ''],
    [403, ''],
    [403, ''],
    [421, ''],
  ]);
});

it.each([
  ['malformed JSON', { ...put(report), body: '{bad' }, 400, 'bad_request'],
  [
    'missing body',
    { method: 'PUT', headers: { 'content-type': 'application/json' } },
    400,
    'bad_request',
  ],
  [
    'wrong content type',
    { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: '{}' },
    415,
    'unsupported_media_type',
  ],
] as const)('refuses %s', async (_, init, status, code) => {
  const { app } = testApp();
  const response = await app.request(path, init);
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    status,
    {
      error: {
        code,
        message: expect.any(String),
        requestId: response.headers.get('x-request-id') ?? '',
      },
    },
  ]);
});

it('refuses a presence body larger than the configured limit', async () => {
  const { app } = testApp({ maxBodyBytes: 10 });
  const response = await app.request(path, put(report));
  expect([response.status, await response.json()]).toEqual([
    413,
    {
      error: {
        code: 'payload_too_large',
        message: 'Choose a Studio project smaller than 20 MB.',
        requestId: response.headers.get('x-request-id') ?? '',
      },
    },
  ]);
});
