/** Pins admission order, strict inputs and complete refusal envelopes without provider requests. */

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { recordUsage } from '../../../src/assistant-proxy/usage';
import { createLogger } from '../../../src/logging';
import type { TurnBody } from '../../../src/schemas/assistant';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';
import { wireUpstreams } from '../../helpers/upstream.test-support';

const fake = fakeProvider();
const now = Date.UTC(2026, 11, 9);
const deps = accountsDeps({ now: () => now, connect: connectTo(fake) });
let bea: Browser;
const app = createApp({
  mode: 'accounts',
  accounts: deps,
  site: deps.site,
  folder: '/charts',
  token: '',
  version: 'test',
  assets: { embedded: new Map() },
  store: createMemoryStore(),
  logger: createLogger('silent'),
});
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  bea = await signIn(deps, 'bea@example.org');
});
beforeEach(async () => {
  deps.db.run(
    'DELETE FROM setting; DELETE FROM model_allow; DELETE FROM provider_key; DELETE FROM assistant_usage; DELETE FROM assistant_limit',
  );
  deps.db.run("INSERT INTO setting VALUES ('assistant.enabled', '1')");
  deps.db.run("INSERT INTO model_allow VALUES ('openrouter', 'listed', 'Listed', 2, 4, NULL, 0)");
  const key = await deps.assistant.keyring.seal('openrouter', 'organization-key');
  deps.db
    .prepare("INSERT INTO provider_key VALUES ('openrouter', 'Org', ?, ?, ?, NULL)")
    .run(key.nonce, key.ciphertext, now);
  fake.reset();
});
afterAll(async () => {
  await fake.close();
  deps.db.close();
});

/** Returns a valid bounded input to alter at each refusal boundary. */
function body(): TurnBody {
  return {
    provider: 'openrouter',
    request: { model: 'listed', system: '', messages: [], tools: [], maxTokens: 65536 },
  };
}
/** Posts the raw input through the accounts and CSRF guards. */
function post(
  value: unknown,
  options: { csrf?: boolean; contentType?: string; raw?: boolean; query?: string } = {},
) {
  return app.request(`${deps.site.origin}/_studio/v1/assistant/turn${options.query ?? ''}`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: bea.cookie,
      ...(options.csrf === false ? {} : { 'x-openstudio-token': bea.csrf }),
      'x-request-id': 'refusal',
      'content-type': options.contentType ?? 'application/json',
    },
    body: options.raw && typeof value === 'string' ? value : JSON.stringify(value),
  });
}
/** Asserts the full refusal and that neither a provider call nor usage write occurred. */
async function refused(
  response: Response,
  status: number,
  expected: { code: string; message: string; issues?: { path: string; message: string }[] },
) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({
    error: { ...expected, requestId: 'refusal' },
  });
  expect(fake.requests).toEqual([]);
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([]);
}

test('policy off wins over an unlisted model and missing key', async () => {
  deps.db.run('DELETE FROM setting; DELETE FROM model_allow; DELETE FROM provider_key');
  await refused(await post(body()), 409, {
    code: 'assistant_off',
    message: 'The assistant is turned off for this workspace. Ask an admin to turn it on.',
  });
});
test('unlisted model wins over mismatched messages and a missing key', async () => {
  deps.db.run('DELETE FROM model_allow; DELETE FROM provider_key');
  const input = body();
  input.request.messages = [{ provider: 'anthropic', message: {} }];
  const message = "This server doesn't offer listed. Choose another model.";
  await refused(await post(input), 400, {
    code: 'model_not_allowed',
    message: message,
    issues: [{ path: 'json.request.model', message }],
  });
});
test('mismatched message provider wins over missing key and exhausted limit', async () => {
  deps.db.run(
    "DELETE FROM provider_key; INSERT INTO setting VALUES ('assistant.defaultWeeklyMicros', '0')",
  );
  const input = body();
  input.request.messages = [
    { provider: 'openrouter', message: {} },
    { provider: 'anthropic', message: {} },
  ];
  await refused(await post(input), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [
      {
        path: 'json.request.messages.1.provider',
        message: 'Every message must come from the chosen provider.',
      },
    ],
  });
});
test('missing key wins over an exhausted limit', async () => {
  deps.db.run(
    "DELETE FROM provider_key; INSERT INTO setting VALUES ('assistant.defaultWeeklyMicros', '0')",
  );
  await refused(await post(body()), 409, {
    code: 'assistant_off',
    message: 'This server has no OpenRouter key. Ask an admin to add one.',
  });
});
test('spend exactly at the limit wins over an unreadable key', async () => {
  deps.db.run(
    "INSERT INTO setting VALUES ('assistant.defaultWeeklyMicros', '1000000'); UPDATE provider_key SET ciphertext = x'00'",
  );
  recordUsage(deps.db, {
    userId: bea.member.id,
    at: now,
    provider: 'openrouter',
    model: 'listed',
    inputTokens: 1,
    outputTokens: 2,
    costMicros: 1000000,
  });
  const response = await post(body());
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({
    error: {
      code: 'over_limit',
      requestId: 'refusal',
      message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    },
  });
  expect(fake.requests).toEqual([]);
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
    {
      userId: bea.member.id,
      day: now,
      provider: 'openrouter',
      model: 'listed',
      inputTokens: 1,
      outputTokens: 2,
      costMicros: 1000000,
      turns: 1,
    },
  ]);
});
test('unreadable organization key returns a typed 503 before contacting the provider', async () => {
  deps.db.run("UPDATE provider_key SET ciphertext = x'00'");
  await refused(await post(body()), 503, {
    code: 'key_unreadable',
    message: "The server can't read its OpenRouter key. Ask an admin to enter it again.",
  });
});

const invalid: { name: string; input: () => unknown; path: string; message: string }[] = [
  {
    name: 'unknown outer key',
    input: () => ({ ...body(), extra: true }),
    path: 'json',
    message: 'Unrecognized key: "extra"',
  },
  {
    name: 'unknown request key',
    input: () => ({ ...body(), request: { ...body().request, extra: true } }),
    path: 'json.request',
    message: 'Unrecognized key: "extra"',
  },
  {
    name: 'custom provider',
    input: () => ({ ...body(), provider: 'custom' }),
    path: 'json.provider',
    message: 'Invalid option: expected one of "openrouter"|"openai"|"anthropic"|"gemini"',
  },
  {
    name: 'empty model',
    input: () => ({ ...body(), request: { ...body().request, model: '' } }),
    path: 'json.request.model',
    message: 'Too small: expected string to have >=1 characters',
  },
  {
    name: '501 messages',
    input: () => ({
      ...body(),
      request: {
        ...body().request,
        messages: Array.from({ length: 501 }, () => ({ provider: 'openrouter', message: {} })),
      },
    }),
    path: 'json.request.messages',
    message: 'Too big: expected array to have <=500 items',
  },
  {
    name: 'tool missing input',
    input: () => ({
      ...body(),
      request: { ...body().request, tools: [{ name: 'tool', description: '' }] },
    }),
    path: 'json.request.tools.0.input',
    message: 'Invalid input: expected record, received undefined',
  },
  {
    name: 'maxTokens zero',
    input: () => ({ ...body(), request: { ...body().request, maxTokens: 0 } }),
    path: 'json.request.maxTokens',
    message: 'Too small: expected number to be >=1',
  },
  {
    name: 'maxTokens 65537',
    input: () => ({ ...body(), request: { ...body().request, maxTokens: 65537 } }),
    path: 'json.request.maxTokens',
    message: 'Too big: expected number to be <=65536',
  },
  {
    name: 'maxTokens fraction',
    input: () => ({ ...body(), request: { ...body().request, maxTokens: 1.5 } }),
    path: 'json.request.maxTokens',
    message: 'Invalid input: expected int, received number',
  },
  {
    name: 'wrong maxTokens type',
    input: () => ({ ...body(), request: { ...body().request, maxTokens: '5' } }),
    path: 'json.request.maxTokens',
    message: 'Invalid input: expected number, received string',
  },
  {
    name: 'missing request',
    input: () => ({ provider: 'openrouter' }),
    path: 'json.request',
    message: 'Invalid input: expected object, received undefined',
  },
];
for (const row of invalid)
  test(`strict turn rejects ${row.name}`, async () => {
    await refused(await post(row.input()), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [{ path: row.path, message: row.message }],
    });
  });
test('non-JSON content is 415', async () => {
  await refused(await post('plain text', { contentType: 'text/plain', raw: true }), 415, {
    code: 'unsupported_media_type',
    message: 'Expected a JSON body.',
  });
});
test('malformed JSON is 400', async () => {
  await refused(await post('{', { raw: true }), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
  });
});
test('body of 4 MiB plus one byte is 413 before JSON validation', async () => {
  await refused(await post('x'.repeat(4 * 1024 * 1024 + 1), { raw: true }), 413, {
    code: 'payload_too_large',
    message: 'Request body is too large.',
  });
});
test('missing CSRF header is 403', async () => {
  await refused(await post(body(), { csrf: false }), 403, {
    code: 'csrf',
    message: 'This page is out of date. Reload it and try again.',
  });
});

test('exhausted allowance with a readable key never calls the provider', async () => {
  deps.db.run("INSERT INTO setting VALUES ('assistant.defaultWeeklyMicros', '0')");
  await refused(await post(body()), 429, {
    code: 'over_limit',
    message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
  });
});

test('turn refuses unknown query keys', async () => {
  await refused(await post(body(), { query: '?extra=1' }), 400, {
    code: 'bad_request',
    message: 'Invalid request.',
    issues: [{ path: 'query', message: 'Unrecognized key: "extra"' }],
  });
});

wireUpstreams();
