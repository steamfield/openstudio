/** Sends authenticated requests for served chart and theme stores. */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import {
  SignedOutError,
  StoreFolderChangedError,
  StoreStoppedError,
  StoreUnavailableError,
} from './errors';
import { errorFor } from './wire';

/** One credential shared by requests and the events stream. */
export interface StoreToken {
  /** Whether the latest refresh confirmed the opening library and member. Absent before refresh. */
  readonly refreshVerified?: boolean;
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
  if (
    isPlainObject(body) &&
    isPlainObject(body.error) &&
    (body.error.code === 'forbidden' || body.error.code === 'publish_off')
  )
    throw errorFor(403, body);
}

/** Creates the shared credential refresh and JSON response path.
 * @throws TypeError when the base URL is invalid.
 * @throws SignedOutError, ForbiddenError, StoreStoppedError or StoreUnavailableError on access or connection failures.
 * @throws Typed storage and format refusals reconstructed by errorFor.
 */
export function createServedRequest(
  base: string,
  options: {
    fetch: typeof fetch;
    token: StoreToken;
    /** Leaves non-access refusals for an API with its own error envelope mapping. */
    allowErrorResponse?: boolean;
  },
): {
  request(path: string, init?: RequestInit): Promise<Response>;
  readJson<T>(response: Response): Promise<T>;
} {
  const origin = new URL(base).origin;
  const root = `${base.replace(/\/$/, '')}/_studio/v1`;
  const send = options.fetch;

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
      if (!options.allowErrorResponse) {
        const body = await readJson<unknown>(response);
        throw errorFor(response.status, body);
      }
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

  return { request, readJson };
}
