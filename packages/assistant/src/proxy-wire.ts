/** Defines the organization assistant's JSON and server-sent event wire contracts. */
import {
  ProviderError,
  type ProviderErrorKind,
  type ProviderId,
  type TurnEvent,
  type TurnRequest,
} from './model-client';
import { PROVIDER_IDS } from './provider-id';

/** Providers an organization can configure. */
export const ORGANIZATION_PROVIDERS = ['openrouter', 'openai', 'anthropic', 'gemini'] as const;
/** A provider supported by the organization's proxy. */
export type OrganizationProvider = (typeof ORGANIZATION_PROVIDERS)[number];
/** The most bytes the server accepts in one serialized `TurnBody`. */
export const MAX_TURN_BODY_BYTES = 4 * 1024 * 1024;
/** One provider-native turn sent to the server. */
export interface TurnBody {
  provider: OrganizationProvider;
  request: TurnRequest;
}
/** An allowed model with administrator-supplied prices. */
export interface OrganizationModel {
  provider: OrganizationProvider;
  id: string;
  label: string;
  pricing: { input: number; output: number };
  contextLength: number | null;
}
/** The assistant policy visible to members. */
export interface OrganizationAssistant {
  enabled: boolean;
  models: OrganizationModel[];
  defaultModel: { provider: OrganizationProvider; id: string } | null;
  sendRows: boolean;
  ownKeys: boolean;
}
/**
 * UTF-8 bytes of the `TurnBody` the proxy client would post for `request`, escapes included.
 * @throws {TypeError} If a native payload cannot be serialized as JSON.
 */
export function turnBodyBytes(provider: ProviderId, request: TurnRequest): number {
  return new TextEncoder().encode(JSON.stringify({ provider, request })).byteLength;
}
/** A streamed event or a refusal after streaming has begun. */
export type TurnFrame = TurnEvent | { type: 'error'; kind: ProviderErrorKind; message: string };
/** A comment keeping a quiet proxy connection alive. */
export const PROXY_HEARTBEAT = ': ping\n\n';
/** Formats one event as an SSE data frame.
 * @throws {TypeError} If a native payload cannot be serialized as JSON.
 */
export function formatTurnFrame(frame: TurnFrame): string {
  return `data: ${JSON.stringify(frame)}\n\n`;
}

const errorKinds: readonly ProviderErrorKind[] = [
  'auth',
  'credit',
  'rateLimit',
  'overloaded',
  'contextLength',
  'network',
  'badRequest',
  'organization',
];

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

/** Checks the member-visible assistant settings at the HTTP boundary. */
export function isOrganizationAssistant(value: unknown): value is OrganizationAssistant {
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

function isNative(value: unknown): boolean {
  return object(value) && PROVIDER_IDS.some((id) => id === value.provider) && 'message' in value;
}

function isFrame(value: unknown): value is TurnFrame {
  if (!object(value)) return false;
  switch (value.type) {
    case 'text':
      return typeof value.delta === 'string';
    case 'toolCall':
      return typeof value.id === 'string' && typeof value.name === 'string' && 'input' in value;
    case 'usage':
      return (
        typeof value.inputTokens === 'number' &&
        Number.isFinite(value.inputTokens) &&
        typeof value.outputTokens === 'number' &&
        Number.isFinite(value.outputTokens) &&
        (value.costUsd === undefined ||
          (typeof value.costUsd === 'number' && Number.isFinite(value.costUsd)))
      );
    case 'done':
      return (
        typeof value.stop === 'string' &&
        ['end', 'toolCalls', 'maxTokens', 'refusal'].includes(value.stop) &&
        isNative(value.native)
      );
    case 'error':
      return errorKinds.some((kind) => kind === value.kind) && typeof value.message === 'string';
    default:
      return false;
  }
}

function parseFrame(data: string, provider: ProviderId): TurnFrame {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch (cause) {
    const error = unreadable(provider);
    error.cause = cause;
    throw error;
  }
  if (!isFrame(value)) throw unreadable(provider);
  return value;
}

function unreadable(provider: ProviderId): ProviderError {
  return new ProviderError(
    'network',
    provider,
    'The server sent an assistant event it could not read.',
  );
}

/** Reads complete JSON data frames while ignoring SSE comments.
 * @throws {ProviderError} When a data frame is not a TurnFrame.
 * @throws {DOMException} Rethrows an abort from the supplied signal.
 * @throws {Error} Propagates failures reading the underlying stream.
 */
export async function* readTurnFrames(
  body: ReadableStream<Uint8Array>,
  provider: ProviderId,
  signal: AbortSignal,
): AsyncGenerator<TurnFrame> {
  signal.throwIfAborted();
  const reader = body.getReader();
  const decoder = new TextDecoder();
  // Cancelling releases a pending read so aborts do not wait for another event.
  const abort = () => {
    void reader.cancel();
  };
  signal.addEventListener('abort', abort, { once: true });
  let pending = '';
  let data: string[] = [];
  try {
    while (true) {
      const chunk = await reader.read();
      signal.throwIfAborted();
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      let end = pending.indexOf('\n');
      while (end !== -1) {
        signal.throwIfAborted();
        const line = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        if (line === '' && data.length) {
          yield parseFrame(data.join('\n'), provider);
          data = [];
        } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
        end = pending.indexOf('\n');
      }
      if (chunk.done) break;
    }
    if (pending.startsWith('data:')) data.push(pending.slice(5).replace(/^ /, ''));
    if (data.length) yield parseFrame(data.join('\n'), provider);
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel();
    reader.releaseLock();
  }
}

/** The authenticated HTTP boundary supplied by the editor. */
export interface ProxyTransport {
  /** GET `/_studio/v1/assistant` with the page's credentials. */
  get(path: '/assistant', signal: AbortSignal): Promise<Response>;
  /** POST JSON with CSRF, refreshing it once on a csrf 403 before retrying. */
  post(path: '/assistant/turn', body: string, signal: AbortSignal): Promise<Response>;
}
