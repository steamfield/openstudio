/** Covers bounded provider requests and cancellation through the accounts routes. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { connectTo } from '../../helpers/fake-provider';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import { type Fixture, fixture, KEY, putKey, refusal } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

const routes = [
  { method: 'PUT', path: '/admin/assistant/keys/openrouter' },
  { method: 'GET', path: '/admin/assistant/catalog/openrouter' },
];

test.each(routes)(
  '$method $path maps a provider timeout to a safe 502',
  async ({ method, path }) => {
    if (method === 'GET') await putKey(f);
    const connect = connectTo(f.fake);
    f.deps.assistant.connect = async (provider, key) => {
      const client = await connect(provider, key);
      // The external provider boundary raises the same reason as an expired deadline.
      const timedOut = async () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      };
      return { ...client, checkKey: timedOut, listModels: timedOut };
    };
    await refusal(
      await f.request(path, method, method === 'PUT' ? { key: KEY } : undefined),
      502,
      'provider_unavailable',
      'OpenRouter did not answer in 15 seconds.',
    );
    expect(
      f.records.filter(
        (record) =>
          typeof record === 'object' &&
          record !== null &&
          'level' in record &&
          record.level === 'error',
      ),
    ).toEqual([]);
    if (method === 'PUT') expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
  },
);

test.each(routes)(
  '$method $path handles client cancellation without an unhandled error log',
  async ({ method, path }) => {
    if (method === 'GET') await putKey(f);
    f.fake.enqueue(method === 'GET' ? '/api/v1/models' : '/api/v1/key', {
      status: 200,
      json: { data: [] },
    });
    const response = await f.app.request(`${f.deps.site.origin}/_studio/v1${path}`, {
      method,
      signal: AbortSignal.abort(),
      headers: {
        host: f.deps.site.host,
        origin: f.deps.site.origin,
        cookie: f.ada.cookie,
        'x-openstudio-token': f.ada.csrf,
        'x-request-id': 'assistant-test',
        'content-type': 'application/json',
      },
      ...(method === 'PUT' ? { body: JSON.stringify({ key: KEY }) } : {}),
    });
    await refusal(response, 502, 'provider_unavailable', 'OpenRouter request was canceled.');
    expect(
      f.records.filter(
        (record) =>
          typeof record === 'object' &&
          record !== null &&
          'level' in record &&
          record.level === 'error',
      ),
    ).toEqual([]);
    if (method === 'PUT') expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
  },
);

wireUpstreams();
