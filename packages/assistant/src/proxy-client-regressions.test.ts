/** Exercises organization configuration and real tool exchanges through the proxy. */
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperations } from '@openstudio/core/operations/apply';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { expect, it } from 'vitest';
import { sseResponse } from '../test/sse';
import { type ReplyEvent, runReply } from './loop';
import { ProviderError, type TurnEvent, type TurnRequest } from './model-client';
import { createProxyClient } from './proxy-client';
import { formatTurnFrame, type OrganizationAssistant, type ProxyTransport } from './proxy-wire';

const signal = new AbortController().signal;
const off = 'The assistant is turned off on this server. Ask an admin to turn it on.';
const config: OrganizationAssistant = {
  enabled: true,
  sendRows: false,
  ownKeys: true,
  defaultModel: { provider: 'openrouter', id: 'new-model' },
  models: [
    {
      provider: 'openrouter',
      id: 'new-model',
      label: 'New model',
      pricing: { input: 2, output: 3 },
      contextLength: null,
    },
    {
      provider: 'anthropic',
      id: 'claude-sonnet-5-5',
      label: 'Claude',
      pricing: { input: 3, output: 15 },
      contextLength: 200000,
    },
    {
      provider: 'openrouter',
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi',
      pricing: { input: 1, output: 4 },
      contextLength: 128000,
    },
  ],
};

function configTransport(value: unknown): ProxyTransport {
  return {
    get: async () => Response.json(value),
    post: async () => {
      throw new Error('Unexpected POST');
    },
  };
}

it('checkKey and listModels GET the assistant policy and preserve model order, prices and server default', async () => {
  const requests: unknown[] = [];
  const proxy = createProxyClient('openrouter', {
    ...configTransport(config),
    get: async (path, receivedSignal) => {
      requests.push({ path, aborted: receivedSignal.aborted });
      return Response.json(config);
    },
  });
  expect(await proxy.checkKey(signal)).toBeUndefined();
  expect(await proxy.listModels(signal)).toEqual([
    {
      id: 'new-model',
      label: 'New model',
      tested: false,
      suggested: true,
      pricing: { input: 2, output: 3 },
    },
    {
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi',
      tested: true,
      pricing: { input: 1, output: 4 },
      contextLength: 128000,
    },
  ]);
  expect(requests).toEqual([
    { path: '/assistant', aborted: false },
    { path: '/assistant', aborted: false },
  ]);
  const otherDefault = createProxyClient(
    'openrouter',
    configTransport({ ...config, defaultModel: { provider: 'anthropic', id: 'new-model' } }),
  );
  expect(await otherDefault.listModels(signal)).toEqual([
    { id: 'new-model', label: 'New model', tested: false, pricing: { input: 2, output: 3 } },
    {
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi',
      tested: true,
      pricing: { input: 1, output: 4 },
      contextLength: 128000,
    },
  ]);
});

const unreadable = "OpenStudio's server sent assistant settings it can't read. Reload the page.";
const invalidConfigs = [
  null,
  [],
  {},
  { ...config, enabled: 'yes' },
  { ...config, models: {} },
  { ...config, sendRows: undefined },
  { ...config, ownKeys: 0 },
  { ...config, defaultModel: { provider: 'custom', id: 'x' } },
  { ...config, defaultModel: { provider: 'openai' } },
  ...[
    null,
    {},
    { ...config.models[0], provider: 'custom' },
    { ...config.models[0], id: 3 },
    { ...config.models[0], label: null },
    { ...config.models[0], pricing: { input: '1', output: 2 } },
    { ...config.models[0], contextLength: '128000' },
  ].map((model) => ({ ...config, models: [model] })),
];
it.each<[unknown, string]>([
  [{ ...config, enabled: false }, off],
  [
    { ...config, models: config.models.filter(({ provider }) => provider === 'anthropic') },
    'This server offers no OpenRouter models. Choose another model.',
  ],
  ...invalidConfigs.map((value): [unknown, string] => [value, unreadable]),
])('refuses the policy %j with its own sentence', async (value, message) => {
  const proxy = createProxyClient('openrouter', configTransport(value));
  for (const result of [proxy.checkKey(signal), proxy.listModels(signal)]) {
    await expect(result).rejects.toBeInstanceOf(ProviderError);
    await expect(result).rejects.toMatchObject({
      provider: 'openrouter',
      kind: 'organization',
      message,
    });
  }
});

it('refuses an unreadable config and retains its parse failure', async () => {
  const proxy = createProxyClient('openrouter', {
    ...configTransport(config),
    get: async () => new Response('<html>Unavailable</html>'),
  });
  for (const result of [proxy.checkKey(signal), proxy.listModels(signal)]) {
    await expect(result).rejects.toMatchObject({
      kind: 'organization',
      message: unreadable,
      cause: expect.any(SyntaxError),
    });
  }
});

it('maps config transport failures and signed-out responses for both methods', async () => {
  const failures = [
    {
      get: async () => {
        throw new TypeError('Offline');
      },
      expected: {
        provider: 'openrouter',
        kind: 'network',
        message: "OpenStudio's server is not answering. Try again in a minute.",
        status: undefined,
      },
    },
    {
      get: async () => new Response(null, { status: 401 }),
      expected: {
        provider: 'openrouter',
        kind: 'organization',
        message: 'Signed out. Sign in again to use the assistant.',
        status: 401,
      },
    },
  ];
  for (const { get, expected } of failures) {
    const proxy = createProxyClient('openrouter', { ...configTransport(config), get });
    for (const result of [proxy.checkKey(signal), proxy.listModels(signal)]) {
      await expect(result).rejects.toBeInstanceOf(ProviderError);
      await expect(result).rejects.toMatchObject(expected);
    }
  }
});

it('rethrows aborts during configuration and POST transport unchanged', async () => {
  const controller = new AbortController();
  const abort = async () => {
    controller.abort();
    controller.signal.throwIfAborted();
    return Response.json(config);
  };
  const proxy = createProxyClient('openrouter', { get: abort, post: abort });
  const request: TurnRequest = { model: 'x', system: '', tools: [], messages: [], maxTokens: 1 };
  const read = async () => {
    for await (const event of proxy.streamTurn(request, controller.signal)) void event;
  };
  for (const result of [
    proxy.checkKey(controller.signal),
    proxy.listModels(controller.signal),
    read(),
  ]) {
    await expect(result).rejects.toBeInstanceOf(DOMException);
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await expect(result).rejects.not.toBeInstanceOf(ProviderError);
  }
});

const change = { operation: 'text.set', label: 'Set the title to “Annual revenue”' };
const firstTurn: TurnEvent[] = [
  {
    type: 'toolCall',
    id: 'edit',
    name: 'text_set',
    input: { key: 'title', text: 'Annual revenue' },
  },
  {
    type: 'done',
    stop: 'toolCalls',
    native: {
      provider: 'openrouter',
      message: {
        role: 'assistant',
        tool_calls: [
          {
            id: 'edit',
            type: 'function',
            function: { name: 'text_set', arguments: '{"key":"title","text":"Annual revenue"}' },
          },
        ],
      },
    },
  },
];
const lastTurn: TurnEvent[] = [
  { type: 'text', delta: 'Updated the title.' },
  {
    type: 'done',
    stop: 'end',
    native: {
      provider: 'openrouter',
      message: { role: 'assistant', content: 'Updated the title.' },
    },
  },
];

it.each([
  false,
  true,
])('runs a two-turn tool exchange and keeps the edit when second-turn limited=%s', async (limited) => {
  let project = fixture('revenue');
  const initial = project;
  const requests: unknown[] = [];
  const events: ReplyEvent[] = [];
  const refusal =
    "You've reached your weekly assistant limit of $5.00. It resets Monday at 00:00 UTC.";
  const proxy = createProxyClient('openrouter', {
    ...configTransport(config),
    post: async (path, body) => {
      requests.push({ path, body: JSON.parse(body) });
      return requests.length === 1
        ? sseResponse(firstTurn.map(formatTurnFrame))
        : limited
          ? Response.json({ error: { code: 'over_limit', message: refusal } }, { status: 429 })
          : sseResponse(lastTurn.map(formatTurnFrame));
    },
  });
  const tools = assistantTools();
  const history = [proxy.assistantMessage('Earlier reply.')];
  const user = proxy.userMessage('Update the title');
  const result = await runReply({
    client: proxy,
    model: 'moonshotai/kimi-k3.1-pro',
    system: 'Help.',
    messages: history,
    request: 'Update the title',
    tools,
    project: () => project,
    apply: (operation) => {
      const applied = applyOperations(project, [operation], {
        newId: () => 'new-id',
        now: () => 0,
      });
      if (!applied.ok) return applied;
      project = applied.project;
      return { ok: true, label: applied.label };
    },
    sendRows: true,
    signal,
    onEvent: (event) => events.push(event),
  });
  const toolMessage = proxy.toolResults([
    { id: 'edit', name: 'text_set', content: change.label, isError: false },
  ]);
  expect(result).toEqual({
    ending: limited
      ? {
          kind: 'providerError',
          error: new ProviderError('organization', 'openrouter', refusal, 429),
        }
      : { kind: 'done' },
    messages: limited
      ? history
      : [
          ...history,
          user,
          firstTurn[1].type === 'done' ? firstTurn[1].native : null,
          toolMessage,
          lastTurn[1].type === 'done' ? lastTurn[1].native : null,
        ],
    changes: [change],
  });
  if (result.ending.kind === 'providerError')
    expect(result.ending.error).toMatchObject({
      kind: 'organization',
      message: refusal,
      status: 429,
    });
  const expected = applyOperations(
    initial,
    [{ name: 'text.set', input: { key: 'title', text: 'Annual revenue' } }],
    { newId: () => 'new-id', now: () => 0 },
  );
  if (!expected.ok) throw new Error(expected.message);
  expect(project).toEqual(expected.project);
  expect(events).toEqual([
    { type: 'change', change },
    ...(limited ? [] : [{ type: 'text', delta: 'Updated the title.' }]),
  ]);
  const sent = (messages: unknown) => ({
    path: '/assistant/turn',
    body: {
      provider: 'openrouter',
      request: {
        model: 'moonshotai/kimi-k3.1-pro',
        system: 'Help.',
        messages,
        tools: [
          ...tools.map(({ name, description, input }) => ({ name, description, input })),
          COMPUTE_TOOL,
          SUGGEST_TOOL,
        ],
        maxTokens: 4096,
      },
    },
  });
  expect(requests).toEqual([
    sent([...history, user]),
    sent([
      ...history,
      user,
      firstTurn[1].type === 'done' ? firstTurn[1].native : null,
      toolMessage,
    ]),
  ]);
});
