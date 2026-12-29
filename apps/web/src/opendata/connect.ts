/** OpenData's PKCE handoff. Session storage holds the handshake and return context, never the key. */
import { readSessionItem, removeSessionItem } from '../shared/session-storage';
import { openDataApiUrl } from './client';
import type { ConnectAttempt, ConnectResume } from './connect-attempt';
import {
  CONNECT_CALLBACK,
  CONNECT_CHANNEL,
  CONNECT_RESUME,
  CONNECT_SESSION,
} from './connect-names';
import { CONNECT_DENIED_COPY } from './copy';

/** Describes a connection refusal the author can act on. */
export class ConnectError extends Error {
  name = 'ConnectError';
}
/** The browser prevented the consent window from opening. */
export class ConnectPopupBlockedError extends ConnectError {}
/** The author declined consent. */
export class ConnectDeniedError extends ConnectError {}

/** The credential returned by a successful code exchange. */
export interface ConnectedOpenData {
  key: string;
  /** The account's address, or "" when OpenData has none for it. */
  email: string;
}
interface PendingConnect {
  verifier: string;
  state: string;
  returnTo: string;
  attempt?: unknown;
}
const INVALID = 'OpenData connection did not match this tab. Connect again.';

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
/** Generates an independent PKCE verifier or authorization state. */
export function token(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function authorizationUrl(pending: PendingConnect): Promise<URL> {
  const callback = new URL('opendata-callback.html', new URL('.', location.href));
  if (
    !/^[a-z0-9.-]+$/.test(callback.hostname) ||
    callback.username ||
    callback.password ||
    (callback.protocol !== 'https:' &&
      !(callback.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(callback.hostname)))
  )
    throw new ConnectError('OpenData needs an HTTPS address, or localhost.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
  const url = new URL('https://tryopendata.ai/connect');
  url.search = new URLSearchParams({
    app: 'OpenStudio',
    callback_url: callback.href,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
    state: pending.state,
  }).toString();
  return url;
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new ConnectError('The saved OpenData connection could not be read. Connect again.', {
      cause,
    });
  }
}
function pendingConnect(value: unknown): PendingConnect {
  if (
    !value ||
    typeof value !== 'object' ||
    !('verifier' in value) ||
    typeof value.verifier !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value.verifier) ||
    !('state' in value) ||
    typeof value.state !== 'string' ||
    !value.state ||
    value.state.length > 512 ||
    !('returnTo' in value) ||
    typeof value.returnTo !== 'string'
  )
    throw new ConnectError(INVALID);
  return {
    verifier: value.verifier,
    state: value.state,
    returnTo: value.returnTo,
    attempt: 'attempt' in value ? value.attempt : undefined,
  };
}
function returnedCode(value: unknown, state: string): string {
  if (!value || typeof value !== 'object' || !('state' in value) || value.state !== state)
    throw new ConnectError(INVALID);
  if ('error' in value && value.error) {
    if (value.error === 'access_denied') throw new ConnectDeniedError(CONNECT_DENIED_COPY);
    throw new ConnectError('OpenData refused the connection. Connect again.');
  }
  if (!('code' in value) || typeof value.code !== 'string' || !value.code.trim())
    throw new ConnectError('OpenData returned no code. Connect again.');
  return value.code;
}
async function exchange(
  code: string,
  verifier: string,
  signal?: AbortSignal,
): Promise<ConnectedOpenData> {
  try {
    const response = await fetch(`${openDataApiUrl().replace(/\/$/, '')}/v1/auth/app-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier }),
      signal,
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch (cause) {
      if (response.ok)
        throw new ConnectError(
          'OpenData returned an unreadable connection response. Connect again.',
          { cause },
        );
    }
    if (!response.ok)
      throw new ConnectError(
        body &&
          typeof body === 'object' &&
          'detail' in body &&
          typeof body.detail === 'string' &&
          body.detail.trim()
          ? body.detail
          : `OpenData refused the connection (HTTP ${response.status}). Connect again.`,
      );
    const { OPENDATA_KEY_FORMAT } = await import('../assistant/keys/vault');
    if (
      !body ||
      typeof body !== 'object' ||
      !('key' in body) ||
      typeof body.key !== 'string' ||
      !OPENDATA_KEY_FORMAT.test(body.key)
    )
      throw new ConnectError('OpenData returned no usable key. Connect again.');
    // OpenData sends "" for an account whose sign-in carries no address. The key still works.
    const email = 'email' in body && typeof body.email === 'string' ? body.email.trim() : '';
    return { key: body.key, email };
  } catch (cause) {
    if (signal?.aborted) throw signal.reason;
    if (cause instanceof ConnectError) throw cause;
    throw new ConnectError('Couldn’t reach OpenData. Connect again.', { cause });
  }
}

/**
 * Opens synchronously so the click's activation permits a popup.
 * @remarks COOP can sever the opener and report a closed window while consent is open.
 * @throws ConnectError when authorization or exchange fails.
 * @throws DOMException on cancellation.
 */
export async function connectInPopup(
  signal: AbortSignal,
  attempt?: ConnectAttempt,
): Promise<ConnectedOpenData> {
  signal.throwIfAborted();
  removeSessionItem(CONNECT_SESSION);
  removeSessionItem(CONNECT_CALLBACK);
  const popup = window.open('about:blank', '_blank', 'popup,width=600,height=760');
  if (!popup) throw new ConnectPopupBlockedError('Allow popups or connect OpenData in this tab.');
  const pending = {
    verifier: token(),
    state: attempt?.identity.id ?? token(),
    returnTo: location.href,
  };
  const channel = new BroadcastChannel(CONNECT_CHANNEL + pending.state);
  let cleanup = () => {};
  try {
    const url = await authorizationUrl(pending);
    signal.throwIfAborted();
    const code = new Promise<string>((resolve, reject) => {
      const finish = (value: unknown) => {
        try {
          resolve(returnedCode(value, pending.state));
        } catch (cause) {
          reject(cause);
        }
      };
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      channel.onmessage = ({ data }: MessageEvent<unknown>) => finish(data);
      cleanup = () => {
        signal.removeEventListener('abort', abort);
      };
    });
    popup.location.href = url.href;
    const returned = await code;
    await attempt?.verify();
    signal.throwIfAborted();
    return await exchange(returned, pending.verifier, signal);
  } finally {
    cleanup();
    channel.close();
    popup.close();
  }
}

/** Saves the verifier and owner before navigating.
 * @throws ConnectError for an invalid destination, changed session or unavailable storage.
 */
export async function connectInThisTab(
  returnTo: string,
  attempt?: ConnectAttempt,
  resume?: ConnectResume,
): Promise<void> {
  let destination: URL;
  try {
    destination = new URL(returnTo, location.href);
  } catch (cause) {
    throw new ConnectError('The return address is invalid. Connect again.', { cause });
  }
  if (destination.origin !== location.origin)
    throw new ConnectError('Return to OpenStudio on this address after connecting.');
  const pending = {
    verifier: token(),
    state: attempt?.identity.id ?? token(),
    returnTo: destination.href,
    attempt: attempt?.identity,
  };
  const url = await authorizationUrl(pending);
  await attempt?.verify();
  removeSessionItem(CONNECT_CALLBACK);
  try {
    if (resume) sessionStorage.setItem(CONNECT_RESUME, JSON.stringify(resume));
    sessionStorage.setItem(CONNECT_SESSION, JSON.stringify(pending));
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
    throw new ConnectError(
      'This browser could not save the connection. Allow popups for this site and connect again.',
      {
        cause,
      },
    );
  }
  location.assign(url.href);
}

/** Consumes the callback exactly once, including refused and malformed handshakes.
 * @throws ConnectError for a malformed handshake, changed owner, denial or failed exchange.
 * @throws DOMException on cancellation.
 */
export async function finishConnectInThisTab(
  restore?: (saved: unknown, state: string) => Promise<AbortSignal>,
): Promise<ConnectedOpenData | null> {
  const saved = readSessionItem(CONNECT_SESSION);
  const callback = readSessionItem(CONNECT_CALLBACK);
  removeSessionItem(CONNECT_SESSION);
  removeSessionItem(CONNECT_CALLBACK);
  if (!saved && !callback) return null;
  if (!saved || !callback)
    throw new ConnectError('OpenData connection was incomplete. Connect again.');
  const pending = pendingConnect(readJson(saved));
  const signal = await restore?.(pending.attempt, pending.state);
  signal?.throwIfAborted();
  return exchange(returnedCode(readJson(callback), pending.state), pending.verifier, signal);
}
