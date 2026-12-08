/** Seeds organization assistant policy and spends through the real accounts proxy. */
import type { OrganizationAssistant, OrganizationModel } from '@openstudio/assistant/proxy-wire';
import { expect } from 'vitest';
import type { accountsServer } from './local-server';

/** A syntactically valid OpenRouter key accepted only by the provider fake. */
export const OPENROUTER_KEY = `sk-or-v1-${'a'.repeat(64)}`;

/** Builds JSON options that survive the browser-command serialization boundary.
 * @throws TypeError when the body cannot be serialized as JSON.
 */
export function json(method: string, body: unknown) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

/** Enables the assistant using a saved key, ordered allowlist and full policy.
 * @throws Assertion or request failures when any seed step is refused.
 */
export async function enableAssistant(
  server: Awaited<ReturnType<typeof accountsServer>>,
  options: {
    models?: OrganizationModel[];
    defaultModel?: OrganizationAssistant['defaultModel'];
    defaultWeeklyLimitUsd?: number | null;
    sendRows?: boolean;
    ownKeys?: boolean;
  } = {},
) {
  const models: OrganizationModel[] = options.models ?? [
    {
      provider: 'openrouter',
      id: 'deepseek/deepseek-v4.1-flash-1017',
      label: 'DeepSeek V4.1 Flash',
      pricing: { input: 0.2, output: 0.8 },
      contextLength: 128000,
    },
    {
      provider: 'openrouter',
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi K3.1 Pro',
      pricing: { input: 3, output: 15 },
      contextLength: 256000,
    },
  ];
  const admin = server.as(server.accounts.admin.email);
  await server.provider.queue('/openrouter.ai/api/v1/key', {
    status: 200,
    json: { data: { label: 'test' } },
  });
  const key = await admin.request(
    '/admin/assistant/keys/openrouter',
    json('PUT', { key: OPENROUTER_KEY }),
  );
  expect(key).toEqual({
    status: 200,
    body: {
      provider: 'openrouter',
      label: '••••aaaa',
      updatedAt: expect.any(Number),
      readable: true,
    },
  });
  expect(await admin.request('/admin/assistant/models', json('PUT', { models }))).toEqual({
    status: 200,
    body: models,
  });
  const defaultModel =
    options.defaultModel === undefined
      ? models[0]
        ? { provider: models[0].provider, id: models[0].id }
        : null
      : options.defaultModel;
  expect(
    (
      await admin.request(
        '/admin/assistant',
        json('PUT', {
          enabled: true,
          sendRows: options.sendRows ?? true,
          ownKeys: options.ownKeys ?? true,
          defaultModel,
          defaultWeeklyLimitUsd: options.defaultWeeklyLimitUsd ?? null,
        }),
      )
    ).status,
  ).toBe(200);
}

/** Creates a complete OpenAI chat stream with exact usage totals. */
export function textFrames(text: string, promptTokens: number, completionTokens: number): string[] {
  const chunk = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
  return [
    chunk({
      id: 'test',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: { content: text }, finish_reason: null }],
    }),
    chunk({
      id: 'test',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    }),
    chunk({
      id: 'test',
      object: 'chat.completion.chunk',
      choices: [],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
    }),
    'data: [DONE]\n\n',
  ];
}

/** Records one priced turn by sending the member's request through the proxy.
 * @throws Assertion or request failures when admission or the provider stream fails.
 */
export async function spend(
  server: Awaited<ReturnType<typeof accountsServer>>,
  email: string,
  model: string,
  promptTokens: number,
  completionTokens: number,
) {
  await server.provider.queue('/openrouter.ai/api/v1/chat/completions', {
    frames: textFrames('Revenue rose each year.', promptTokens, completionTokens),
  });
  const answer = await server.as(email).request(
    '/assistant/turn',
    json('POST', {
      provider: 'openrouter',
      request: {
        model,
        system: 'Explain the chart.',
        messages: [
          { provider: 'openrouter', message: { role: 'user', content: 'Describe revenue.' } },
        ],
        tools: [],
        maxTokens: 4096,
      },
    }),
  );
  expect(answer.status).toBe(200);
  expect(answer.body).toContain('"type":"done"');
}
