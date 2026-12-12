import type { ProviderErrorKind, TurnRequest } from './model-client';
import type { OrganizationAssistant, ProxyTransport } from './proxy-wire';

export const signal = new AbortController().signal;

export const request: TurnRequest = {
  model: 'moonshotai/kimi-k3.1-pro',
  system: 'Help the author.',
  messages: [{ provider: 'openrouter', message: { role: 'user', content: 'Hello' } }],
  tools: [
    { name: 'inspect', description: 'Inspect a column', input: { type: 'object', properties: {} } },
  ],
  maxTokens: 123,
};

export function transport(response: () => Response | Promise<Response>): ProxyTransport {
  return { get: async () => response(), post: async () => response() };
}

export const failures: {
  status: number;
  code: string;
  kind: ProviderErrorKind;
  message: string;
}[] = [
  {
    status: 409,
    code: 'assistant_off',
    kind: 'organization',
    message: 'The assistant is turned off for this workspace. Ask an admin to turn it on.',
  },
  {
    status: 400,
    code: 'model_not_allowed',
    kind: 'organization',
    message: "This server doesn't offer this model. Choose another model.",
  },
  {
    status: 429,
    code: 'over_limit',
    kind: 'organization',
    message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
  },
  {
    status: 429,
    code: 'too_many_turns',
    kind: 'organization',
    message: 'You have two answers running. Wait for one to finish.',
  },
  {
    status: 503,
    code: 'key_unreadable',
    kind: 'organization',
    message: "The server can't read its OpenRouter key. Ask an admin to enter it again.",
  },
  {
    status: 413,
    code: 'payload_too_large',
    kind: 'contextLength',
    message: 'This request is too large.',
  },
  { status: 400, code: 'bad_request', kind: 'badRequest', message: 'Choose a model.' },
  { status: 400, code: 'invalid_input', kind: 'badRequest', message: 'Choose a valid model.' },
  { status: 403, code: 'csrf', kind: 'organization', message: 'Reload the page and try again.' },
  {
    status: 401,
    code: 'assistant_off',
    kind: 'organization',
    message: 'Signed out. Sign in again to use the assistant.',
  },
  {
    status: 502,
    code: 'provider_unavailable',
    kind: 'network',
    message: "OpenStudio's server is not answering. Try again in a minute.",
  },
];

export const off = 'The assistant is turned off for this workspace. Ask an admin to turn it on.';

export const config: OrganizationAssistant = {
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

export function configTransport(value: unknown): ProxyTransport {
  return {
    get: async () => Response.json(value),
    post: async () => {
      throw new Error('Unexpected POST');
    },
  };
}

export const unreadable =
  "OpenStudio's server sent assistant settings it can't read. Reload the page.";
