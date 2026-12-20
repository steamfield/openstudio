/**
 * Asks the demo server who is signed in. The static demo page carries no session tag, so a
 * remembered sign-in only counts once `GET /me` confirms it with a member, a CSRF value and a
 * server version this editor was built for.
 */
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import type { ServerTag } from '@openstudio/library/location';
import type { TokenRefresh } from './served-token';

/** The same-origin path that answers with the signed-in member. */
export const ME_PATH = '/_studio/v1/me';

/** Long enough for a cold Worker and Tunnel, short enough that a stalled box still stops. */
const ME_TIMEOUT_MS = 15_000;

/** The signed-in member as `GET /me` describes them. */
export interface DemoMember {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  workspace: string | null;
}

/** What the server said about this browser's session. */
export type DemoSession =
  | { status: 'member'; member: DemoMember; tag: ServerTag }
  | { status: 'signed-out' }
  | { status: 'unavailable'; reason: string };

/** Shown when the server cannot be reached, answers with an error or times out. */
export const SERVER_NOT_ANSWERING =
  'The OpenStudio server is not answering. Your charts are kept on the server, so nothing is lost.';
/** Shown when the Worker's daily request limit, or the server's own limit, turns the editor away. */
export const SERVER_BUSY = 'The OpenStudio server is taking no more requests right now.';
/** Shown when `GET /me` answers with something this editor cannot read. */
export const SERVER_UNREADABLE = 'The OpenStudio server sent an answer this editor could not read.';

/** Explains a server running a different release from this editor. */
export function versionMismatch(serverVersion: string): string {
  return `This editor is version ${APP_VERSION} and the server is version ${serverVersion}, so they cannot work together until the server is updated.`;
}

/** The library cannot open until the server confirms or refuses the remembered sign-in. */
export class DemoSessionUnavailableError extends Error {
  override name = 'DemoSessionUnavailableError';
}

function readMember(body: Record<string, unknown>): DemoMember | null {
  const { id, name, email, role, workspace } = body;
  if (typeof id !== 'string' || !id) return null;
  if (typeof name !== 'string' || typeof email !== 'string') return null;
  if (role !== 'admin' && role !== 'member') return null;
  if (workspace !== null && typeof workspace !== 'string') return null;
  return { id, name, email, role, workspace };
}

/**
 * Turns a `GET /me` answer into a session. `host` is the page's public host, which names the
 * library exactly as a direct install's injected tag does.
 */
export function readDemoSession(status: number, body: unknown, host: string): DemoSession {
  if (status === 401) return { status: 'signed-out' };
  if (status === 429) return { status: 'unavailable', reason: SERVER_BUSY };
  if (status !== 200) return { status: 'unavailable', reason: SERVER_NOT_ANSWERING };
  if (!isPlainObject(body)) return { status: 'unavailable', reason: SERVER_UNREADABLE };
  const member = readMember(body);
  const { csrf, version } = body;
  if (!member || typeof csrf !== 'string' || !csrf || typeof version !== 'string')
    return { status: 'unavailable', reason: SERVER_UNREADABLE };
  if (version !== APP_VERSION) return { status: 'unavailable', reason: versionMismatch(version) };
  return {
    status: 'member',
    member,
    tag: { token: csrf, folder: host, version, mode: 'accounts' },
  };
}

/**
 * Reads the signed-in member from the page's own origin, never from a cache.
 * @throws DOMException (AbortError) when `signal` aborts.
 */
export async function fetchDemoSession(
  fetch: typeof globalThis.fetch,
  signal?: AbortSignal,
): Promise<DemoSession> {
  const deadline = AbortSignal.timeout(ME_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(ME_PATH, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
  } catch (cause) {
    signal?.throwIfAborted();
    console.warn('The OpenStudio server did not answer the session request.', cause);
    return { status: 'unavailable', reason: SERVER_NOT_ANSWERING };
  }
  const host = globalThis.location.host;
  if (response.status !== 200) return readDemoSession(response.status, null, host);
  try {
    return readDemoSession(200, await response.json(), host);
  } catch (cause) {
    signal?.throwIfAborted();
    console.warn('The OpenStudio server sent a session answer that is not JSON.', cause);
    return { status: 'unavailable', reason: SERVER_UNREADABLE };
  }
}

/**
 * Reads a fresh CSRF value for the member this tab opened with. Another member signed in on the
 * same browser counts as a change, so the tab never saves as someone else.
 * @throws DOMException (AbortError) when `signal` aborts.
 */
export async function refreshDemoToken(
  memberId: string,
  fetch: typeof globalThis.fetch,
  signal?: AbortSignal,
): Promise<TokenRefresh> {
  const session = await fetchDemoSession(fetch, signal);
  if (session.status !== 'member') return { status: 'unavailable' };
  if (session.member.id !== memberId) return { status: 'changed' };
  return { status: 'ready', token: session.tag.token };
}
