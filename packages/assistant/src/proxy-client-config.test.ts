/** Proxy client assistant policy: checkKey and listModels, unreadable or invalid config, and their transport failures. */
import { expect, it } from 'vitest';
import { ProviderError, type TurnRequest } from './model-client';
import { createProxyClient } from './proxy-client';
import { config, configTransport, off, signal, unreadable } from './proxy-client.test-support';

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
