/** Sends provider-native assistant turns through the authenticated server proxy. */
import {
  anthropicAssistantMessage,
  anthropicToolResults,
  anthropicUserMessage,
} from './adapters/anthropic-request';
import {
  geminiAssistantMessage,
  geminiToolResults,
  geminiUserMessage,
} from './adapters/gemini-request';
import {
  openAIChatAssistantMessage,
  openAIChatToolResults,
  openAIChatUserMessage,
} from './adapters/openai-chat-request';
import {
  type ModelClient,
  type ModelInfo,
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from './model-client';
import { PROVIDERS } from './providers';
import {
  ORGANIZATION_PROVIDERS,
  type OrganizationAssistant,
  type OrganizationModel,
  type OrganizationProvider,
  type ProxyTransport,
  readTurnFrames,
  type TurnBody,
} from './proxy-wire';

const OFF = 'The assistant is turned off on this server. Ask an admin to turn it on.';
const UNREADABLE = "OpenStudio's server sent assistant settings it can't read. Reload the page.";
const NETWORK = "OpenStudio's server is not answering. Try again in a minute.";
const DROPPED = 'The connection to the server dropped.';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProvider(value: unknown): value is OrganizationProvider {
  return ORGANIZATION_PROVIDERS.some((provider) => provider === value);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isModel(value: unknown): value is OrganizationModel {
  return (
    object(value) &&
    isProvider(value.provider) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    object(value.pricing) &&
    finite(value.pricing.input) &&
    finite(value.pricing.output) &&
    (value.contextLength === null || finite(value.contextLength))
  );
}

function isConfig(value: unknown): value is OrganizationAssistant {
  return (
    object(value) &&
    typeof value.enabled === 'boolean' &&
    typeof value.sendRows === 'boolean' &&
    typeof value.ownKeys === 'boolean' &&
    Array.isArray(value.models) &&
    value.models.every(isModel) &&
    (value.defaultModel === null ||
      (object(value.defaultModel) &&
        isProvider(value.defaultModel.provider) &&
        typeof value.defaultModel.id === 'string'))
  );
}

function failure(
  provider: OrganizationProvider,
  kind: ProviderErrorKind,
  message: string,
  status?: number,
  cause?: unknown,
): ProviderError {
  const error = new ProviderError(kind, provider, message, status);
  if (cause !== undefined) error.cause = cause;
  return error;
}

function transportFailure(
  error: unknown,
  provider: OrganizationProvider,
  signal: AbortSignal,
): never {
  signal.throwIfAborted();
  if (error instanceof TypeError) throw failure(provider, 'network', NETWORK, undefined, error);
  throw error;
}

function refusalKind(code: unknown): ProviderErrorKind {
  switch (code) {
    case 'assistant_off':
    case 'model_not_allowed':
    case 'over_limit':
    case 'too_many_turns':
    case 'key_unreadable':
    case 'csrf':
      return 'organization';
    case 'payload_too_large':
      return 'contextLength';
    case 'bad_request':
    case 'invalid_input':
      return 'badRequest';
    default:
      return 'network';
  }
}

async function httpFailure(
  response: Response,
  provider: OrganizationProvider,
  signal: AbortSignal,
): Promise<ProviderError> {
  let body: unknown;
  try {
    body = await response.json();
  } catch (cause) {
    signal.throwIfAborted();
    if (cause instanceof Error && cause.name === 'AbortError') throw cause;
    return failure(
      provider,
      response.status === 401 ? 'organization' : 'network',
      response.status === 401 ? 'Signed out. Sign in again to use the assistant.' : NETWORK,
      response.status,
      cause,
    );
  }
  signal.throwIfAborted();
  if (response.status === 401)
    return failure(
      provider,
      'organization',
      'Signed out. Sign in again to use the assistant.',
      response.status,
    );
  const envelope = object(body) && object(body.error) ? body.error : undefined;
  const kind = refusalKind(envelope?.code);
  return failure(
    provider,
    kind === 'network' || typeof envelope?.message !== 'string' ? 'network' : kind,
    kind !== 'network' && typeof envelope?.message === 'string' ? envelope.message : NETWORK,
    response.status,
  );
}

async function configuration(
  provider: OrganizationProvider,
  transport: ProxyTransport,
  signal: AbortSignal,
): Promise<OrganizationAssistant> {
  let response: Response;
  try {
    signal.throwIfAborted();
    response = await transport.get('/assistant', signal);
  } catch (error) {
    transportFailure(error, provider, signal);
  }
  if (response.status !== 200) throw await httpFailure(response, provider, signal);
  let value: unknown;
  try {
    value = await response.json();
  } catch (cause) {
    signal.throwIfAborted();
    if (cause instanceof Error && cause.name === 'AbortError') throw cause;
    throw failure(provider, 'organization', UNREADABLE, undefined, cause);
  }
  signal.throwIfAborted();
  if (!isConfig(value)) throw failure(provider, 'organization', UNREADABLE);
  if (!value.enabled) throw failure(provider, 'organization', OFF);
  if (!value.models.some((model) => model.provider === provider))
    throw failure(
      provider,
      'organization',
      `This server offers no ${PROVIDERS[provider].label} models. Choose another model.`,
    );
  return value;
}

function modelList(config: OrganizationAssistant, provider: OrganizationProvider): ModelInfo[] {
  return config.models
    .filter((model) => model.provider === provider)
    .map((model) => ({
      id: model.id,
      label: model.label,
      tested: PROVIDERS[provider].testedModels.includes(model.id),
      pricing: model.pricing,
      ...(model.contextLength === null ? {} : { contextLength: model.contextLength }),
      ...(config.defaultModel?.provider === provider && config.defaultModel.id === model.id
        ? { suggested: true }
        : {}),
    }));
}

function messages(
  provider: OrganizationProvider,
): Pick<ModelClient, 'userMessage' | 'assistantMessage' | 'toolResults'> {
  switch (provider) {
    case 'anthropic':
      return {
        userMessage: anthropicUserMessage,
        assistantMessage: anthropicAssistantMessage,
        toolResults: anthropicToolResults,
      };
    case 'gemini':
      return {
        userMessage: (text) => geminiUserMessage(provider, text),
        assistantMessage: (text) => geminiAssistantMessage(provider, text),
        toolResults: (results) => geminiToolResults(provider, results),
      };
    default:
      return {
        userMessage: (text) => openAIChatUserMessage(provider, text),
        assistantMessage: (text) => openAIChatAssistantMessage(provider, text),
        toolResults: (results) => openAIChatToolResults(provider, results),
      };
  }
}

async function* streamTurn(
  provider: OrganizationProvider,
  transport: ProxyTransport,
  request: TurnRequest,
  signal: AbortSignal,
): AsyncGenerator<TurnEvent> {
  try {
    signal.throwIfAborted();
    const body: TurnBody = { provider, request };
    const response = await transport.post('/assistant/turn', JSON.stringify(body), signal);
    signal.throwIfAborted();
    if (response.status !== 200) throw await httpFailure(response, provider, signal);
    if (
      !response.body ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
        'text/event-stream'
    ) {
      throw failure(provider, 'network', DROPPED);
    }
    let done = false;
    for await (const frame of readTurnFrames(response.body, provider, signal)) {
      if (frame.type === 'error') throw failure(provider, frame.kind, frame.message);
      if (frame.type === 'done') done = true;
      yield frame;
    }
    if (!done) throw failure(provider, 'network', DROPPED);
  } catch (error) {
    transportFailure(error, provider, signal);
  }
}

/** Builds a provider client using the server's organization key.
 * @throws {ProviderError} Client methods refuse unavailable policy, HTTP, stream or network failures.
 * @throws {DOMException} Async methods rethrow aborts from their supplied signal.
 * @throws {Error} Async methods propagate unexpected transport failures.
 */
export function createProxyClient(
  provider: OrganizationProvider,
  transport: ProxyTransport,
): ModelClient {
  return {
    provider,
    ...messages(provider),
    async checkKey(signal) {
      await configuration(provider, transport, signal);
    },
    async listModels(signal) {
      return modelList(await configuration(provider, transport, signal), provider);
    },
    streamTurn: (request, signal) => streamTurn(provider, transport, request, signal),
  };
}
