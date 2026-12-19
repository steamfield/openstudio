/** Covers credential verification, encryption, replacement and safe failure responses. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createKeyring } from '../../../src/assistant-proxy/keyring';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import {
  DEFAULTS,
  type Fixture,
  fixture,
  invalid,
  KEY,
  MODELS,
  NOW,
  putKey,
  refusal,
  success,
} from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

test('provider keys are trimmed, verified once, encrypted and never exposed or logged', async () => {
  const info = await putKey(f, `  ${KEY} \n`);
  const rows = f.deps.db.query<Record<string, unknown>, []>('SELECT * FROM provider_key').all();
  expect(rows).toEqual([
    {
      provider: 'openrouter',
      label: '••••3f9a',
      nonce: expect.any(Uint8Array),
      ciphertext: expect.any(Uint8Array),
      updatedAt: NOW,
      updatedBy: f.ada.member.id,
    },
  ]);
  for (const row of rows) expect(Object.values(row)).not.toContain(KEY);
  expect(
    f.fake.requests.map(({ method, path, headers, body }) => ({
      method,
      path,
      authorization: headers.authorization,
      body,
    })),
  ).toEqual([{ method: 'GET', path: '/api/v1/key', authorization: `Bearer ${KEY}`, body: null }]);
  expect(JSON.stringify(f.records)).not.toContain(KEY);
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, keys: [info] });
  const row = f.deps.db
    .query<{ nonce: Uint8Array; ciphertext: Uint8Array }, []>(
      'SELECT nonce, ciphertext FROM provider_key',
    )
    .get();
  if (!row) throw new Error('Expected the stored credential');
  expect(await f.deps.assistant.keyring.open('openrouter', row)).toBe(KEY);
  await putKey(f, 'short');
  await success(await f.request('/admin/assistant'), {
    ...DEFAULTS,
    keys: [{ ...info, label: '••••' }],
  });
});

test('auth refusal writes no key and preserves the exact corrective sentence', async () => {
  f.fake.enqueue('/api/v1/key', {
    status: 401,
    json: { error: { message: 'No auth credentials found' } },
  });
  await invalid(
    await f.request('/admin/assistant/keys/openrouter', 'PUT', { key: KEY }),
    'key',
    'OpenRouter refused this key: “No auth credentials found” Check that you copied all of it.',
  );
  expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
});

test('a failed replacement keeps the previously verified key', async () => {
  const info = await putKey(f);
  f.fake.enqueue('/api/v1/key', { status: 401, json: { error: { message: 'Refused' } } });
  await invalid(
    await f.request('/admin/assistant/keys/openrouter', 'PUT', { key: 'bad-replacement' }),
    'key',
    'OpenRouter refused this key: “Refused” Check that you copied all of it.',
  );
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, keys: [info] });
  const row = f.deps.db
    .query<{ nonce: Uint8Array; ciphertext: Uint8Array }, []>(
      'SELECT nonce, ciphertext FROM provider_key',
    )
    .get();
  if (!row) throw new Error('Expected the original credential');
  expect(await f.deps.assistant.keyring.open('openrouter', row)).toBe(KEY);
});

test('Anthropic overload is a provider refusal and writes no key', async () => {
  f.fake.enqueue('/v1/models', {
    status: 529,
    json: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
  });
  await refusal(
    await f.request('/admin/assistant/keys/anthropic', 'PUT', { key: KEY }),
    502,
    'provider_unavailable',
    'Overloaded',
  );
  expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
});

test.each(['', '   ', 'k'.repeat(513), `${KEY}\u200B`, 'key-with\nembedded-newline'])(
  'invalid key length or whitespace (%s) is refused before contacting the provider',
  async (key) => {
    await invalid(
      await f.request('/admin/assistant/keys/openrouter', 'PUT', { key }),
      'key',
      'Paste the whole API key.',
    );
    expect(f.fake.requests).toEqual([]);
    expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
  },
);

test('unreadable keys are reported in settings, refused by catalog, and do not block member config', async () => {
  const sealed = await createKeyring('a-different-server-secret-at-least-32-characters').seal(
    'openrouter',
    KEY,
  );
  f.deps.db
    .prepare(
      'INSERT INTO provider_key (provider, label, nonce, ciphertext, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('openrouter', '••••3f9a', sealed.nonce, sealed.ciphertext, NOW, f.ada.member.id);
  await success(await f.request('/admin/assistant'), {
    ...DEFAULTS,
    keys: [{ provider: 'openrouter', label: '••••3f9a', updatedAt: NOW, readable: false }],
  });
  await refusal(
    await f.request('/admin/assistant/catalog/openrouter'),
    503,
    'key_unreadable',
    "The server can't read its OpenRouter key. Ask an admin to enter it again.",
  );
  expect(f.fake.requests).toEqual([]);
  await success(await f.request('/admin/assistant/models', 'PUT', { models: MODELS }), MODELS);
  f.deps.db.prepare('INSERT INTO setting (key, value) VALUES (?, ?)').run('assistant.enabled', '1');
  await success(await f.request('/assistant', 'GET', undefined, f.bea), {
    enabled: true,
    models: MODELS.slice(0, 1),
    defaultModel: null,
    sendRows: true,
    ownKeys: true,
  });
  const info = await putKey(f);
  await success(await f.request('/admin/assistant'), {
    ...DEFAULTS,
    enabled: true,
    models: MODELS,
    keys: [info],
  });
  f.fake.enqueue('/api/v1/models', { status: 200, json: { data: [] } });
  await success(await f.request('/admin/assistant/catalog/openrouter'), []);
});

test('deleting keys reports absence, removes the row and retains allowed models', async () => {
  await refusal(
    await f.request('/admin/assistant/keys/openai', 'DELETE'),
    404,
    'not_found',
    'Resource not found.',
  );
  f.fake.enqueue('/api/v1/models', { status: 200, json: { data: [] } });
  await success(await f.request('/admin/assistant/keys/openai', 'PUT', { key: KEY }), {
    provider: 'openai',
    label: '••••3f9a',
    updatedAt: NOW,
    readable: true,
  });
  const models = [{ ...MODELS[0], provider: 'openai' }];
  await success(await f.request('/admin/assistant/models', 'PUT', { models }), models);
  await success(await f.request('/admin/assistant/keys/openai', 'DELETE'), '', 204);
  expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, models });
});

test.each([401, 503])('key refusal %s masks every echoed credential', async (status) => {
  f.fake.enqueue('/api/v1/key', {
    status,
    json: { error: { message: `Rejected "${KEY}"; retry "${KEY}".` } },
  });
  const response = await f.request('/admin/assistant/keys/openrouter', 'PUT', { key: KEY });
  expect(await response.clone().text()).not.toContain(KEY);
  if (status === 401)
    await invalid(
      response,
      'key',
      'OpenRouter refused this key: “Rejected "••••"; retry "••••".” Check that you copied all of it.',
    );
  else await refusal(response, 502, 'provider_unavailable', 'Rejected "••••"; retry "••••".');
  expect(JSON.stringify(f.records)).not.toContain(KEY);
  expect(f.deps.db.query('SELECT * FROM provider_key').all()).toEqual([]);
});

wireUpstreams();
