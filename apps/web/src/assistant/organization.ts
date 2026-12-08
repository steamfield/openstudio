/** Connects the editor to the workspace assistant and reads its advisory policy. */
import type { ModelInfo } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import {
  isOrganizationAssistant,
  type OrganizationAssistant,
  type OrganizationProvider,
  type ProxyTransport,
} from '@openstudio/assistant/proxy-wire';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import type { StoreToken } from '@openstudio/library/served-request';
import type { MemberUsage } from './usage-words';

/** The member's weekly usage report. */
export type { MemberUsage } from './usage-words';

/** Adds the member usage endpoint to the proxy's HTTP boundary. */
export interface OrganizationTransport extends ProxyTransport {
  usage(signal: AbortSignal): Promise<Response>;
}

/** Builds authenticated requests without translating the proxy's HTTP refusals.
 * @throws {TypeError} When fetch cannot reach the server.
 * @throws {DOMException} When the caller aborts a request or refresh.
 * @throws {Error} Propagates unexpected fetch failures.
 */
export function createOrganizationTransport(
  token: StoreToken,
  fetch: typeof globalThis.fetch,
): OrganizationTransport {
  async function request(path: string, signal: AbortSignal, body?: string): Promise<Response> {
    const rejected = token.currentToken();
    const send = (value: string) => {
      const headers = new Headers({ 'X-OpenStudio-Token': value });
      if (body !== undefined) {
        headers.set('Content-Type', 'application/json');
        headers.set('Origin', location.origin);
      }
      return fetch(`${location.origin}/_studio/v1${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers,
        body,
        signal,
      });
    };
    const response = await send(rejected);
    if (response.status !== 403 || (await forbidden(response, signal))) return response;
    let refreshed: string | null;
    try {
      refreshed = await token.refreshToken(rejected, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof Error && error.name === 'AbortError') throw error;
      return response;
    }
    return refreshed && refreshed !== rejected ? send(refreshed) : response;
  }
  return {
    get: (path, signal) => request(path, signal),
    post: (path, body, signal) => request(path, signal, body),
    usage: (signal) => request('/me/assistant-usage', signal),
  };
}

async function forbidden(response: Response, signal: AbortSignal): Promise<boolean> {
  try {
    const body: unknown = await response.clone().json();
    return isPlainObject(body) && isPlainObject(body.error) && body.error.code === 'forbidden';
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error && error.name === 'AbortError') throw error;
    // Empty and non-JSON 403 responses retain the page-token refresh meaning.
    return false;
  }
}

const NETWORK = "OpenStudio's server is not answering. Try again in a minute.";
const UNREADABLE = "OpenStudio's server sent assistant settings it can't read. Reload the page.";

/** Reads settings, preserving an actionable notice for every failed response.
 * @throws {DOMException} When the caller aborts the read.
 */
export async function readOrganization(
  transport: OrganizationTransport,
  signal: AbortSignal,
): Promise<{ kind: 'ready'; config: OrganizationAssistant } | { kind: 'failed'; message: string }> {
  try {
    const response = await transport.get('/assistant', signal);
    signal.throwIfAborted();
    if (response.status === 401)
      return { kind: 'failed', message: 'Signed out. Sign in again to use the assistant.' };
    if (response.status !== 200) return { kind: 'failed', message: NETWORK };
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof Error && error.name === 'AbortError') throw error;
      return { kind: 'failed', message: UNREADABLE };
    }
    signal.throwIfAborted();
    return isOrganizationAssistant(body)
      ? { kind: 'ready', config: body }
      : { kind: 'failed', message: UNREADABLE };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error && error.name === 'AbortError') throw error;
    return { kind: 'failed', message: NETWORK };
  }
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isUsage(value: unknown): value is MemberUsage {
  return (
    isPlainObject(value) &&
    finite(value.weekStart) &&
    finite(value.resetsAt) &&
    finite(value.spentUsd) &&
    (value.limitUsd === null || finite(value.limitUsd)) &&
    finite(value.inputTokens) &&
    finite(value.outputTokens) &&
    finite(value.turns)
  );
}

/** Reads valid usage, logging one failure and leaving the caller's last report intact.
 * @throws {DOMException} When the caller aborts the read.
 */
export async function readUsage(
  transport: OrganizationTransport,
  signal: AbortSignal,
): Promise<MemberUsage | null> {
  let status: number | undefined;
  try {
    const response = await transport.usage(signal);
    status = response.status;
    if (response.status === 200) {
      const body: unknown = await response.json();
      signal.throwIfAborted();
      if (isUsage(body)) {
        const { weekStart, resetsAt, spentUsd, limitUsd, inputTokens, outputTokens, turns } = body;
        return { weekStart, resetsAt, spentUsd, limitUsd, inputTokens, outputTokens, turns };
      }
    }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error && error.name === 'AbortError') throw error;
  }
  console.warn('Could not read assistant usage.', { status });
  return null;
}

/** Lists allowed models in server order, taking the first provider for a duplicate id. */
export function organizationModels(config: OrganizationAssistant): ModelInfo[] {
  const seen = new Set<string>();
  return config.models
    .filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map(({ provider, id, label, pricing, contextLength }) => ({
      id,
      label,
      pricing,
      tested: PROVIDERS[provider].testedModels.includes(id),
      ...(contextLength === null ? {} : { contextLength }),
      ...(config.defaultModel?.id === id && config.defaultModel.provider === provider
        ? { suggested: true }
        : {}),
    }));
}

/** Resolves a model to its first listed provider. */
export function modelProvider(
  config: OrganizationAssistant,
  id: string,
): OrganizationProvider | undefined {
  return config.models.find((model) => model.id === id)?.provider;
}

/** Reads the remembered workspace model; refused storage counts as no choice. */
export function readOrganizationModel(host: string): string | undefined {
  try {
    return localStorage.getItem(`openstudio.assistant.organizationModel.${host}`) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Remembers the workspace model; refused storage leaves the tab's choice in memory. */
export function writeOrganizationModel(host: string, id: string): void {
  try {
    localStorage.setItem(`openstudio.assistant.organizationModel.${host}`, id);
  } catch {
    // Model persistence is optional when storage is refused.
  }
}
