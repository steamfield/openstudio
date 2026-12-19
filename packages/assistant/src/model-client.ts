/**
 * Provider-neutral model client contract and streaming turn types shared by the
 * reply loop, provider adapters and evaluation runner.
 */

import type { JsonSchema } from '@openstudio/core/assistant/json-schema';
import type { ProviderId } from './provider-id';

export type { ProviderId } from './provider-id';

/** A provider's own message, kept verbatim and whole; the loop never looks inside. */
export interface NativeMessage {
  readonly provider: ProviderId;
  readonly message: unknown;
}

/** Tool declaration passed to a provider adapter with an unlowered core JSON Schema. */
export interface ToolDefinition {
  name: string;
  description: string;
  input: JsonSchema;
}

/** Result of one tool execution returned to the model on the following turn. */
export interface ToolResult {
  id: string;
  name: string;
  content: string;
  isError: boolean;
  /**
   * A PNG of the chart, base64 without a data URL prefix, that the provider message builders send
   * as native image input. Set only on a successful `render_chart` result for the next turn.
   */
  pngBase64?: string;
}

/** Maximum output requested for one model response, including through the workspace proxy. */
export const MAX_OUTPUT_TOKENS = 65_536;

/** Whether the catalog reports a usable output ceiling. */
export function isTokenCeiling(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Provider-neutral input to a single streamed model turn. */
export interface TurnRequest {
  model: string;
  system: string;
  messages: readonly NativeMessage[];
  tools: readonly ToolDefinition[];
  maxTokens: number;
}

/**
 * Event emitted by a provider adapter while streaming one turn.
 * A `toolCall` carries parsed JSON input, or the raw string when streamed arguments fail to parse.
 */
export type TurnEvent =
  | { type: 'text'; delta: string }
  | { type: 'toolCall'; id: string; name: string; input: unknown }
  | { type: 'usage'; inputTokens: number; outputTokens: number; costUsd?: number }
  | { type: 'done'; stop: 'end' | 'toolCalls' | 'maxTokens' | 'refusal'; native: NativeMessage };

/** Tool-capable model metadata returned by a provider's model list. */
export interface ModelInfo {
  id: string;
  label: string;
  tested: boolean;
  /** Set only when true: the provider profile lists this model as suggested. */
  suggested?: boolean;
  /** Tokens the model accepts in one request, when the provider lists it. */
  contextLength?: number;
  /** Maximum output tokens when reported in the provider catalog. */
  maxOutputTokens?: number;
  /** US dollars per million input and output tokens, when the provider lists them. */
  pricing?: { input: number; output: number };
}

/** Seam between the assistant reply loop and a single model provider's wire format. */
export interface ModelClient {
  readonly provider: ProviderId;
  /**
   * Verifies that the configured credentials are accepted by the provider.
   * @throws {ProviderError} When the key is refused or the endpoint cannot be reached.
   */
  checkKey(signal: AbortSignal): Promise<void>;
  /**
   * Lists tool-capable models available to this key, with tested models listed first.
   * @throws {ProviderError} When the provider rejects or fails the request.
   */
  listModels(signal: AbortSignal): Promise<ModelInfo[]>;
  /**
   * Streams one model turn and yields provider-neutral turn events ending in `done`.
   * @throws {ProviderError} On provider HTTP, stream or network failures.
   * @throws {DOMException} Rethrows the abort error when `signal` is aborted.
   */
  streamTurn(request: TurnRequest, signal: AbortSignal): AsyncIterable<TurnEvent>;
  /** Builds a provider-native user message carrying plain text. */
  userMessage(text: string): NativeMessage;
  /**
   * Builds a provider-native assistant message carrying plain text, shaped like the
   * message a text-only turn returns, for recording a reply's outcome in history.
   */
  assistantMessage(text: string): NativeMessage;
  /** Builds one provider-native message answering every tool call of the previous turn in call order. */
  toolResults(results: readonly ToolResult[]): NativeMessage;
}

/** Categorized expected failure from a provider HTTP or streaming boundary. */
export type ProviderErrorKind =
  | 'auth'
  | 'credit'
  | 'rateLimit'
  | 'overloaded'
  | 'contextLength'
  | 'network'
  | 'badRequest'
  /** A server policy refusal shown as is and never retried. */
  | 'organization';

/**
 * Expected failure surfaced by a provider adapter, carrying the provider's own message.
 */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly provider: ProviderId;
  readonly status?: number;

  /**
   * Creates a typed provider error with its classification, provider id, message and optional HTTP status.
   * @throws {Error} Never.
   */
  constructor(kind: ProviderErrorKind, provider: ProviderId, message: string, status?: number) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.provider = provider;
    if (status !== undefined) this.status = status;
  }
}

/** Connection options supplied when constructing a provider client (`baseUrl` required for `'custom'`). */
export interface ClientOptions {
  key: string;
  baseUrl?: string;
}

/** Portable fetch call signature for provider transports and HTTP replay helpers. */
export type FetchTransport = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
