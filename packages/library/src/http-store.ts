/** Adapts chart and private assistant HTTP resources to the library store contract. */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
} from './assistant-record';
import {
  ChartNotFoundError,
  SignedOutError,
  StoreFolderChangedError,
  StoreStoppedError,
  StoreUnavailableError,
} from './errors';
import type { ChartMeta, ChartRecord, ChartStore } from './types';
import { errorFor } from './wire';

/** One credential shared by requests and the events stream. */
export interface StoreToken {
  currentToken(): string;
  refreshToken(rejected: string, signal?: AbortSignal): Promise<string | null>;
}

/**
 * Classifies access refusals before the request decides whether to refresh its credential.
 * @throws SignedOutError when the session ended.
 * @throws ForbiddenError when the member cannot perform the action.
 * @throws StoreUnavailableError when a refusal cannot be read or has a malformed message.
 */
async function checkAccess(response: Response): Promise<void> {
  if (response.status === 401) throw new SignedOutError('Signed out. Sign in again to save.');
  if (response.status !== 403) return;
  let body: unknown;
  try {
    const text = await response.text();
    try {
      body = JSON.parse(text);
    } catch (cause) {
      // Empty and non-JSON refusals retain the shared-token CSRF meaning.
      if (cause instanceof SyntaxError) return;
      throw cause;
    }
  } catch (cause) {
    throw new StoreUnavailableError(
      'OpenStudio could not read the response. Try again, or reload the page.',
      { cause },
    );
  }
  if (isPlainObject(body) && isPlainObject(body.error) && body.error.code === 'forbidden')
    throw errorFor(403, body);
}

/**
 * Creates a token-authenticated store over the served chart resources.
 * @throws TypeError when the base URL is invalid.
 * Store methods reject with typed access, storage and format refusals from the server.
 */
export function createHttpStore(
  base: string,
  options: {
    fetch: typeof fetch;
    token: StoreToken;
  },
): ChartStore & { kind: 'http'; folderProblems(): string[] } {
  const origin = new URL(base).origin;
  const root = `${base.replace(/\/$/, '')}/_studio/v1`;
  const send = options.fetch;
  let problems: string[] = [];

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const run = async () => {
      const headers = new Headers(init.headers);
      const rejected = options.token.currentToken();
      headers.set('X-OpenStudio-Token', rejected);
      if (init.method && init.method !== 'GET') headers.set('Origin', origin);
      try {
        return { response: await send(`${root}${path}`, { ...init, headers }), rejected };
      } catch (cause) {
        throw new StoreStoppedError(
          'OpenStudio on this computer stopped. Start it again to save.',
          { cause },
        );
      }
    };
    let attempt = await run();
    await checkAccess(attempt.response);
    if (attempt.response.status === 403) {
      let refreshed: string | null;
      try {
        refreshed = await options.token.refreshToken(attempt.rejected, init.signal ?? undefined);
      } catch (cause) {
        if (cause instanceof StoreFolderChangedError) throw cause;
        throw new StoreUnavailableError(
          'OpenStudio could not reconnect. Reload the page and try again.',
          { cause },
        );
      }
      if (!refreshed)
        throw new StoreUnavailableError(
          'OpenStudio could not reconnect. Reload the page and try again.',
        );
      attempt = await run();
      await checkAccess(attempt.response);
    }
    const { response } = attempt;
    if (!response.ok) {
      if (response.status === 403)
        throw new StoreStoppedError(
          'OpenStudio could not reconnect. Start it again, then reload the page.',
        );
      const body = await readJson<unknown>(response);
      throw errorFor(response.status, body);
    }
    return response;
  }

  async function readJson<T>(response: Response): Promise<T> {
    let body: string | null = null;
    try {
      body = await response.text();
      return JSON.parse(body);
    } catch (cause) {
      throw new StoreUnavailableError(
        'OpenStudio could not read the response. Try again, or reload the page.',
        { cause: { status: response.status, body, cause } },
      );
    }
  }

  const chartPath = (id: string) => `/charts/${encodeURIComponent(id)}`;
  async function getAssistant(id: string): Promise<AssistantRecord | null> {
    const assistant = await readJson<unknown>(await request(`${chartPath(id)}/assistant`));
    return assistant === null ? null : parseAssistantRecord(assistant);
  }

  async function putAssistant(id: string, assistant: AssistantRecord | null): Promise<void> {
    await request(`${chartPath(id)}/assistant`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(assistant),
    });
  }

  return {
    kind: 'http',
    folderProblems: () => [...problems],
    async list({ includeDeleted } = {}) {
      const response = await request(`/charts${includeDeleted ? '?includeDeleted=1' : ''}`);
      const page = await readJson<{ charts: ChartMeta[]; misnamed: string[] } | null>(response);
      if (!page || !Array.isArray(page.charts) || !Array.isArray(page.misnamed))
        throw new StoreUnavailableError(
          'OpenStudio could not read the chart list. Reload the page and try again.',
          { cause: { status: response.status, body: page } },
        );
      problems = [...page.misnamed];
      return page.charts;
    },
    async get(id): Promise<ChartRecord | null> {
      try {
        const record = await readJson<ChartRecord>(await request(chartPath(id)));
        let assistant: AssistantRecord | null = null;
        try {
          assistant = await getAssistant(id);
        } catch (error) {
          // A failed read is not "no record": saving after it would clear the stored one.
          if (!(error instanceof AssistantRecordError || error instanceof ChartNotFoundError))
            throw error;
          console.warn('Could not read the chart assistant record.', {
            errorClass: error instanceof Error ? error.constructor.name : typeof error,
          });
        }
        return {
          meta: record.meta,
          body: record.body,
          ...(assistant === null ? {} : { assistant }),
        };
      } catch (error) {
        if (error instanceof ChartNotFoundError) return null;
        throw error;
      }
    },
    async getMeta(id): Promise<ChartMeta | null> {
      try {
        return await readJson<ChartMeta>(await request(`${chartPath(id)}/meta`));
      } catch (error) {
        if (error instanceof ChartNotFoundError) return null;
        throw error;
      }
    },
    async put(record, { expectedRevision } = {}): Promise<ChartMeta> {
      const assistant =
        record.assistant == null ? record.assistant : parseAssistantRecord(record.assistant);
      const headers = new Headers({ 'Content-Type': 'text/plain' });
      if (expectedRevision === null) headers.set('If-None-Match', '*');
      else headers.set('If-Match', expectedRevision === undefined ? '*' : `"${expectedRevision}"`);
      const meta = await readJson<ChartMeta>(
        await request(chartPath(record.meta.id), {
          method: 'PUT',
          headers,
          body: record.body,
          ...(new TextEncoder().encode(record.body).byteLength < 60 * 1024
            ? { keepalive: true }
            : {}),
        }),
      );
      if (assistant !== undefined) await putAssistant(record.meta.id, assistant);
      return meta;
    },
    getAssistant,
    putAssistant,
    async delete(id, at) {
      await request(`${chartPath(id)}?at=${encodeURIComponent(at)}`, { method: 'DELETE' });
    },
    async restore(id) {
      await request(`${chartPath(id)}/restore`, { method: 'POST' });
    },
    async purge(before, { keep } = {}) {
      const response = await request('/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ before, keep }),
      });
      const result = await readJson<{ purged: number }>(response);
      return result.purged;
    },
  };
}
