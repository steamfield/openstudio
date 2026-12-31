/**
 * Exercises the real app through app.request to check the public HTTP contract. It covers
 * health, OpenAPI, error envelopes, response headers and request logging.
 */

import { describe, expect, it } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { ErrorEnvelope, errorTable } from '../../src/errors';
import { jsonBody, testApp } from '../helpers/app';

async function expectEnvelope(res: Response, code: keyof typeof errorTable) {
  expect(res.status).toBe(errorTable[code].status);
  expect(res.headers.get('content-type')).toMatch(/^application\/json/);
  const body = ErrorEnvelope.parse(await res.json());
  expect(body.error.code).toBe(code);
  expect(body.error.message).toBe(errorTable[code].message);
  expect(res.headers.get('x-request-id')).toBe(body.error.requestId);
  return body;
}

describe('health and the OpenAPI document', () => {
  it('GET /_studio/v1/health answers ok with a request id', async () => {
    const { app, requests } = testApp();
    const res = await app.request('/_studio/v1/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 'test-version' });
    expect(res.headers.get('x-request-id')).toMatch(/^[\w=-]+$/);
    expect(requests()).toMatchObject([
      { level: 'debug', route: '/_studio/v1/health', status: 200 },
    ]);
  });

  it('GET /openapi.json documents every route and the error envelope', async () => {
    const { app } = testApp();
    const doc: {
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
      components: { schemas: Record<string, unknown> };
    } = await (await app.request('/openapi.json')).json();
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/_studio/v1/beat',
      '/_studio/v1/charts',
      '/_studio/v1/charts/{id}',
      '/_studio/v1/charts/{id}/assistant',
      '/_studio/v1/charts/{id}/last-agent-edit',
      '/_studio/v1/charts/{id}/meta',
      '/_studio/v1/charts/{id}/project',
      '/_studio/v1/charts/{id}/restore',
      '/_studio/v1/health',
      '/_studio/v1/presence',
      '/_studio/v1/projects',
      '/_studio/v1/projects/restore',
      '/_studio/v1/projects/{id}',
      '/_studio/v1/purge',
    ]);
    expect(
      Object.fromEntries(
        Object.entries(doc.paths).map(([path, methods]) => [
          path,
          Object.fromEntries(
            Object.entries(methods).map(([method, operation]) => [
              method,
              Object.keys(operation.responses).sort(),
            ]),
          ),
        ]),
      ),
    ).toEqual({
      '/_studio/v1/beat': { post: ['204', '400', '403', '421'] },
      '/_studio/v1/health': { get: ['200'] },
      '/_studio/v1/presence': { put: ['204', '400', '403', '413', '415', '421'] },
      '/_studio/v1/charts': { get: ['200', '400', '500'] },
      '/_studio/v1/charts/{id}': {
        get: ['200', '404', '500'],
        put: ['200', '400', '404', '409', '412', '413', '422', '500', '507'],
        delete: ['204', '400', '404', '409', '500', '507'],
      },
      '/_studio/v1/charts/{id}/assistant': {
        get: ['200', '400', '404', '500'],
        put: ['204', '400', '404', '413', '415', '500', '507'],
      },
      '/_studio/v1/charts/{id}/last-agent-edit': { get: ['200', '404', '500'] },
      '/_studio/v1/charts/{id}/meta': { get: ['200', '404', '500'] },
      '/_studio/v1/charts/{id}/restore': { post: ['204', '404', '409', '500', '507'] },
      '/_studio/v1/purge': { post: ['200', '400', '403', '413', '415', '500', '507'] },
      '/_studio/v1/charts/{id}/project': {
        put: ['204', '400', '404', '413', '415', '422', '500', '507'],
      },
      '/_studio/v1/projects': {
        get: ['200', '400', '500'],
        post: ['201', '400', '413', '415', '422', '500', '507'],
      },
      '/_studio/v1/projects/{id}': {
        patch: ['200', '400', '403', '413', '415', '422', '500', '507'],
        delete: ['200', '400', '403', '422', '500', '507'],
      },
      '/_studio/v1/projects/restore': {
        post: ['200', '400', '403', '413', '415', '422', '500', '507'],
      },
    });
    for (const input of ['CreateProject', 'ProjectPatch', 'ChartProject', 'ProjectReceipt'])
      expect(doc.components.schemas).toHaveProperty(`${input}.additionalProperties`, false);
    expect(doc.components.schemas).toHaveProperty('LibraryProject');
    expect(doc.components.schemas).toHaveProperty('ChartMeta.properties.pendingData', {
      type: 'boolean',
    });
    expect(doc.components.schemas).not.toHaveProperty(
      'ChartMeta.required',
      expect.arrayContaining(['pendingData']),
    );
    expect(doc.components.schemas).toHaveProperty('Error');
  });
});

describe('request ids', () => {
  it('keeps a supplied safe request id and replaces an unsafe one', async () => {
    const { app } = testApp();
    const kept = await app.request('/_studio/v1/health', {
      headers: { 'x-request-id': 'abc-123' },
    });
    expect(kept.headers.get('x-request-id')).toBe('abc-123');
    const replaced = await app.request('/_studio/v1/health', {
      headers: { 'x-request-id': 'evil" level=fatal' },
    });
    expect(replaced.headers.get('x-request-id')).toMatch(/^[\w=-]+$/);
  });
});

describe('errors', () => {
  it.each([
    ['unknown body field', { before: 1, extra: true }, 'json'],
    ['missing cutoff', {}, 'json.before'],
    ['wrong cutoff type', { before: 'one' }, 'json.before'],
    ['null cutoff', { before: null }, 'json.before'],
    ['wrong keep type', { before: 1, keep: 'chart' }, 'json.keep'],
    ['invalid retained id', { before: 1, keep: ['bad_name'] }, 'json.keep.0'],
    ['invalid confirmed id', { before: 1, only: ['bad_name'] }, 'json.only.0'],
  ])('purge with %s is the 400 envelope with issues', async (_, body, path) => {
    const { app } = testApp();
    const res = await app.request('/_studio/v1/purge', jsonBody(body));
    const envelope = await expectEnvelope(res, 'bad_request');
    expect(envelope).toEqual({
      error: {
        code: 'bad_request',
        message: 'Invalid request.',
        requestId: res.headers.get('x-request-id') ?? '',
        issues: [{ path, message: expect.any(String) }],
      },
    });
  });

  it.each([
    ['unknown query key', '/_studio/v1/charts?sort=title', 'query'],
    ['invalid includeDeleted', '/_studio/v1/charts?includeDeleted=0', 'query.includeDeleted'],
    ['missing deletion time', '/_studio/v1/charts/chart?', 'query.at'],
    ['unknown deletion query', '/_studio/v1/charts/chart?at=1&x=1', 'query'],
    ['empty deletion time', '/_studio/v1/charts/chart?at=', 'query.at'],
    ['invalid deletion time', '/_studio/v1/charts/chart?at=NaN', 'query.at'],
  ])('%s is the 400 envelope', async (_, path, issuePath) => {
    const { app } = testApp();
    const response = await app.request(path, {
      method: path.includes('/chart?') ? 'DELETE' : 'GET',
    });
    const body = await expectEnvelope(response, 'bad_request');
    expect(body.error.issues).toEqual([{ path: issuePath, message: expect.any(String) }]);
  });

  it('malformed JSON is the 400 envelope', async () => {
    const { app } = testApp();
    await expectEnvelope(
      await app.request('/_studio/v1/purge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not json',
      }),
      'bad_request',
    );
  });

  it("a purge body that isn't JSON is the 415 envelope", async () => {
    const { app } = testApp();
    await expectEnvelope(
      await app.request('/_studio/v1/purge', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'before=1',
      }),
      'unsupported_media_type',
    );
  });

  it('a body over the limit maps the store refusal to the 413 envelope with the core sentence', async () => {
    const { app } = testApp({ maxBodyBytes: 64 });
    const res = await app.request('/_studio/v1/purge', {
      ...jsonBody({ keep: ['x'.repeat(200)] }),
      headers: { 'content-type': 'application/json', 'x-request-id': 'over-limit' },
    });
    expect([
      res.status,
      res.headers.get('content-type')?.split(';')[0],
      res.headers.get('x-request-id') ?? '',
      ErrorEnvelope.parse(await res.json()),
    ]).toEqual([
      413,
      'application/json',
      'over-limit',
      {
        error: {
          code: 'payload_too_large',
          message: 'Choose a Studio project smaller than 20 MB.',
          requestId: 'over-limit',
        },
      },
    ]);
  });

  it('a missing chart passes through onError with the 404 envelope and one request record', async () => {
    const { app, requests } = testApp();
    const response = await app.request('/_studio/v1/charts/chart-1');
    expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
      404,
      {
        error: {
          code: 'not_found',
          message: 'There is no chart chart-1.',
          id: 'chart-1',
          requestId: response.headers.get('x-request-id') ?? '',
        },
      },
    ]);
    expect(requests()).toEqual([
      {
        level: 'info',
        time: expect.any(String),
        msg: 'request',
        requestId: response.headers.get('x-request-id'),
        method: 'GET',
        route: '/_studio/v1/charts/:id',
        status: 404,
        durationMs: expect.any(Number),
      },
    ]);
  });

  it('a wrong method is the 404 envelope with one request record', async () => {
    const { app, requests } = testApp();
    await expectEnvelope(await app.request('/_studio/v1/charts', { method: 'POST' }), 'not_found');
    expect(requests()).toEqual([expect.objectContaining({ method: 'POST', status: 404 })]);
  });

  it('an unknown page path serves the fixture editor with its server tag', async () => {
    const { app, requests } = testApp();
    const response = await app.request('/nope');
    expect([response.status, response.headers.get('cache-control'), await response.text()]).toEqual(
      [
        200,
        'no-store',
        '<html lang="en"><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;test-token&quot;,&quot;folder&quot;:&quot;/tmp/example&quot;,&quot;version&quot;:&quot;test-version&quot;}"></head><body>API fixture editor</body></html>\n',
      ],
    );
    expect(requests()).toEqual([expect.objectContaining({ method: 'GET', status: 200 })]);
  });

  it('a thrown defect is a generic 500; the log has class and cause code without either message', async () => {
    const failing = {
      ...createMemoryStore(),
      list: () =>
        Promise.reject(
          new TypeError('db password=hunter2\ncontinued-secret', {
            cause: Object.assign(new Error('secret'), { code: 'EACCES' }),
          }),
        ),
    };
    const { app, records } = testApp({ store: failing });
    const res = await app.request('/_studio/v1/charts');
    expect(await res.clone().text()).not.toContain('secret');
    const envelope = await expectEnvelope(res, 'internal');
    expect(JSON.stringify(envelope)).not.toContain('hunter2');
    const logged = records.filter((record) => record.msg === 'unhandled error');
    expect(logged).toEqual([
      {
        level: 'error',
        time: expect.any(String),
        msg: 'unhandled error',
        errorClass: 'TypeError',
        causeClass: 'Error',
        causeCode: 'EACCES',
        requestId: envelope.error.requestId,
        stack: expect.stringMatching(/at /),
      },
    ]);
    expect(JSON.stringify(records)).not.toContain('hunter2');
    expect(JSON.stringify(records)).not.toContain('secret');
  });
});
