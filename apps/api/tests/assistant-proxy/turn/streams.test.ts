/** Exercises recorded provider turns, native replay and safe failures through accounts HTTP. */

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import type { OrganizationProvider, TurnFrame } from '@openstudio/assistant/proxy-wire';
import { readTurnFrames } from '@openstudio/assistant/proxy-wire';
import anthropic from '@openstudio/assistant/test/recordings/anthropic/tool-call-thinking.json';
import gemini from '@openstudio/assistant/test/recordings/gemini/tool-call-thought-signature.json';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import type { TurnBody } from '../../../src/schemas/assistant';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';
import { wireUpstreams } from '../../helpers/upstream.test-support';

const fake = fakeProvider();
const now = Date.UTC(2026, 11, 9, 12);
const deps = accountsDeps({ now: () => now, connect: connectTo(fake) });
let bea: Browser;
const logs: Record<string, unknown>[] = [];
const app = createApp({
  mode: 'accounts',
  accounts: deps,
  site: deps.site,
  folder: '/charts',
  token: '',
  version: 'test',
  assets: { embedded: new Map() },
  store: createMemoryStore(),
  logger: createLogger('debug', {
    write: (line) => {
      logs.push(JSON.parse(line));
    },
  }),
});
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  bea = await signIn(deps, 'bea@example.org');
});
beforeEach(() => {
  deps.db.run(
    'DELETE FROM setting; DELETE FROM model_allow; DELETE FROM provider_key; DELETE FROM assistant_usage; DELETE FROM assistant_limit',
  );
  deps.db.run("INSERT INTO setting VALUES ('assistant.enabled', '1')");
  fake.reset();
  logs.length = 0;
});
afterAll(async () => {
  await fake.close();
  deps.db.close();
});

/** Seeds organization configuration using the credential boundary and real SQL. */
async function configure(provider: OrganizationProvider, model: string) {
  const sealed = await deps.assistant.keyring.seal(provider, 'org-key-secret');
  deps.db
    .prepare('INSERT INTO provider_key VALUES (?, ?, ?, ?, ?, NULL)')
    .run(provider, provider, sealed.nonce, sealed.ciphertext, now);
  deps.db
    .prepare('INSERT INTO model_allow VALUES (?, ?, ?, 2, 4, NULL, 0)')
    .run(provider, model, model);
}
/** Sends a turn as Bea. */
function post(
  provider: OrganizationProvider,
  model: string,
  messages: TurnBody['request']['messages'] = [],
) {
  return app.request(`${deps.site.origin}/_studio/v1/assistant/turn`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: bea.cookie,
      'x-openstudio-token': bea.csrf,
      'x-request-id': 'turn-test',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      provider,
      request: { model, system: '', messages, tools: [], maxTokens: 65536 },
    }),
  });
}
/** Reads the complete public frame sequence. */
async function frames(response: Response, provider: OrganizationProvider): Promise<TurnFrame[]> {
  expect([response.status, response.headers.get('x-accel-buffering')]).toEqual([200, 'no']);
  if (!response.body) throw new Error('Missing turn stream');
  return Array.fromAsync(readTurnFrames(response.body, provider, new AbortController().signal));
}

test('OpenRouter recorded text uses allowlist prices and records today', async () => {
  await configure('openrouter', kimi.model);
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events.map((e) => e.frame),
  });
  expect(await frames(await post('openrouter', kimi.model), 'openrouter')).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.000832 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'openrouter',
        message: {
          role: 'assistant',
          content: 'The title has been set to “Provider spike.”',
          reasoning:
            'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.',
          reasoning_details: [
            {
              type: 'reasoning.text',
              text: 'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.',
              format: 'unknown',
              index: 0,
            },
          ],
        },
      },
    },
  ]);
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
    {
      userId: bea.member.id,
      day: Date.UTC(2026, 11, 9),
      provider: 'openrouter',
      model: kimi.model,
      inputTokens: 320,
      outputTokens: 48,
      costMicros: 832,
      turns: 1,
    },
  ]);
  expect(
    fake.requests.map(({ headers, body, method, path }) => ({
      authorization: headers.authorization,
      body,
      method,
      path,
    })),
  ).toEqual([
    {
      authorization: 'Bearer org-key-secret',
      method: 'POST',
      path: '/api/v1/chat/completions',
      body: {
        model: kimi.model,
        messages: [{ role: 'system', content: '' }],
        max_tokens: 65536,
        stream: true,
        stream_options: { include_usage: true },
        tools: [],
      },
    },
  ]);
});

for (const provider of ['anthropic', 'gemini'] as const) {
  test(`${provider} tool calls and signed native messages survive a two-turn exchange`, async () => {
    const recording = provider === 'anthropic' ? anthropic : gemini;
    await configure(provider, recording.model);
    const path =
      provider === 'anthropic'
        ? '/v1/messages'
        : `/v1beta/models/${recording.model}:streamGenerateContent`;
    for (const exchange of recording.exchanges)
      fake.enqueue(path, { frames: exchange.events.map((e) => e.frame) });
    const native =
      provider === 'anthropic'
        ? {
            provider,
            message: {
              role: 'assistant',
              content: [
                {
                  type: 'thinking',
                  thinking: 'The author wants to set the chart title to Quarterly Revenue.',
                  signature: 'EqQBCgIYAhIMredactedThinkingSignature1',
                },
                {
                  type: 'tool_use',
                  id: 'toolu_redacted_1',
                  name: 'text_set',
                  input: { field: 'title', value: 'Quarterly Revenue' },
                },
              ],
            },
          }
        : {
            provider,
            message: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    name: 'text_set',
                    args: { field: 'title', value: 'Quarterly Revenue' },
                  },
                  thoughtSignature: 'EjQKQnVpbHQtaW4tdGhvdWdodC1zaWduYXR1cmUtcmVkYWN0ZWQtMQ==',
                },
              ],
            },
          };
    expect(await frames(await post(provider, recording.model), provider)).toEqual([
      {
        type: 'toolCall',
        id: provider === 'anthropic' ? 'toolu_redacted_1' : expect.any(String),
        name: 'text_set',
        input: { field: 'title', value: 'Quarterly Revenue' },
      },
      {
        type: 'usage',
        inputTokens: provider === 'anthropic' ? 120 : 118,
        outputTokens: provider === 'anthropic' ? 48 : 24,
        costUsd: provider === 'anthropic' ? 0.000432 : 0.000332,
      },
      { type: 'done', stop: 'toolCalls', native },
    ]);
    expect(await frames(await post(provider, recording.model, [native]), provider)).toEqual([
      { type: 'text', delta: 'Updated the title to ' },
      { type: 'text', delta: '"Quarterly Revenue".' },
      {
        type: 'usage',
        inputTokens: provider === 'anthropic' ? 185 : 164,
        outputTokens: provider === 'anthropic' ? 11 : 10,
        costUsd: provider === 'anthropic' ? 0.000414 : 0.000368,
      },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider,
          message:
            provider === 'anthropic'
              ? {
                  role: 'assistant',
                  content: [{ type: 'text', text: 'Updated the title to "Quarterly Revenue".' }],
                }
              : {
                  role: 'model',
                  parts: [{ text: 'Updated the title to ' }, { text: '"Quarterly Revenue".' }],
                },
        },
      },
    ]);
    expect(fake.requests[1].body).toEqual(
      provider === 'anthropic'
        ? {
            model: recording.model,
            max_tokens: 65536,
            stream: true,
            system: '',
            messages: [native.message],
            tools: [],
          }
        : {
            contents: [native.message],
            systemInstruction: { parts: [{ text: '' }] },
            generationConfig: { maxOutputTokens: 65536 },
          },
    );
  });
}

for (const [status, providerKind, kind, message] of [
  [401, 'auth', 'organization', "OpenRouter refused this server's key. Ask an admin to check it."],
  [
    402,
    'credit',
    'organization',
    "OpenRouter declined the request: this server's account is out of credit. Ask an admin.",
  ],
  [529, 'overloaded', 'overloaded', 'provider-private-message'],
] as const) {
  test(`provider HTTP ${status} produces one safe error and sanitized warn log`, async () => {
    await configure('openrouter', kimi.model);
    fake.enqueue('/api/v1/chat/completions', {
      status,
      json: { error: { message: 'provider-private-message' } },
    });
    expect(await frames(await post('openrouter', kimi.model), 'openrouter')).toEqual([
      { type: 'error', kind, message },
    ]);
    expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([]);
    expect(
      logs
        .filter((l) => l.level === 'warn' || l.level === 'error')
        .map(({ time, ...record }) => record),
    ).toEqual([
      {
        level: 'warn',
        msg: 'assistant provider error',
        requestId: 'turn-test',
        memberId: bea.member.id,
        provider: 'openrouter',
        model: kimi.model,
        kind: providerKind,
        status,
      },
    ]);
  });
}

test('a provider stream ending without done forwards its network error and records nothing', async () => {
  await configure('openrouter', kimi.model);
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events
      .filter((e) => e.frame.includes('The title has been set'))
      .map((e) => e.frame),
  });
  expect(await frames(await post('openrouter', kimi.model), 'openrouter')).toEqual([
    { type: 'text', delta: 'The title has been set' },
    {
      type: 'error',
      kind: 'network',
      message: 'The provider stream ended without a recognized finish_reason.',
    },
  ]);
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([]);
});

for (const [name, message, expected] of [
  [
    'key occurrences',
    'Rejected org-key-secret twice: org-key-secret.',
    'Rejected •••• twice: ••••.',
  ],
  ['long message', 'x'.repeat(2000), 'OpenRouter returned an error. Try again.'],
  ['empty message', '', 'OpenRouter returned an error. Try again.'],
  ['300-character boundary', 'x'.repeat(300), 'x'.repeat(300)],
  ['301-character boundary', 'x'.repeat(301), 'OpenRouter returned an error. Try again.'],
] as const) {
  test(`provider errors sanitize ${name} before forwarding`, async () => {
    await configure('openrouter', kimi.model);
    fake.enqueue('/api/v1/chat/completions', { status: 400, json: { error: { message } } });
    expect(await frames(await post('openrouter', kimi.model), 'openrouter')).toEqual([
      { type: 'error', kind: 'badRequest', message: expected },
    ]);
    expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([]);
  });
}

wireUpstreams();
