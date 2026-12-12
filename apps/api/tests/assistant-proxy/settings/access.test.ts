/** Covers administrator authorization and the accounts CSRF guard. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import { DEFAULTS, type Fixture, fixture, MODELS, POLICY, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

test('members are forbidden on every admin assistant route before validation and nothing is written', async () => {
  const settings = f.deps.db.query('SELECT * FROM setting ORDER BY key').all();
  const routes: { path: string; method: string; body?: unknown }[] = [
    { path: '/admin/assistant', method: 'GET' },
    { path: '/admin/assistant', method: 'PUT', body: POLICY },
    { path: '/admin/assistant/keys/openrouter', method: 'PUT', body: { key: 'long-enough-key' } },
    { path: '/admin/assistant/keys/openrouter', method: 'DELETE' },
    { path: '/admin/assistant/catalog/openrouter', method: 'GET' },
    { path: '/admin/assistant/models', method: 'PUT', body: { models: MODELS } },
    { path: `/admin/assistant/limits/${f.bea.member.id}`, method: 'PUT', body: { weeklyUsd: 10 } },
    { path: `/admin/assistant/limits/${f.bea.member.id}`, method: 'DELETE' },
    { path: '/admin/assistant', method: 'PUT', body: { invalid: true } },
  ];
  for (const { path, method, body } of routes)
    await refusal(
      await f.request(path, method, body, f.bea),
      403,
      'forbidden',
      'Your role does not allow this.',
    );
  expect(f.deps.db.query('SELECT * FROM setting ORDER BY key').all()).toEqual(settings);
  expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
  expect(f.deps.db.query('SELECT * FROM model_allow').all()).toEqual([]);
  expect(f.deps.db.query('SELECT * FROM assistant_limit').all()).toEqual([]);
  expect(f.fake.requests).toEqual([]);
});

test('a write without CSRF is refused by the accounts guard', async () => {
  const response = await f.app.request(`${f.deps.site.origin}/_studio/v1/admin/assistant`, {
    method: 'PUT',
    headers: {
      host: f.deps.site.host,
      origin: f.deps.site.origin,
      cookie: f.ada.cookie,
      'content-type': 'application/json',
      'x-request-id': 'assistant-test',
    },
    body: JSON.stringify({ ...POLICY, enabled: true }),
  });
  await refusal(response, 403, 'csrf', 'This page is out of date. Reload it and try again.');
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

wireUpstreams();
