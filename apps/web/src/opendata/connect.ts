/** OpenData's PKCE handoff. Only the verifier and single-use code enter session storage. */
import { openDataApiUrl } from './client';

export const CONNECT_SESSION = 'openstudio-opendata-connect';
export const CONNECT_CALLBACK = 'openstudio-opendata-callback';
export const CONNECT_CHANNEL = 'openstudio-opendata-';
export const CONNECT_RESUME = 'openstudio-opendata-resume';

export class ConnectError extends Error {
  name = 'ConnectError';
}
export class ConnectPopupBlockedError extends ConnectError {}

export interface ConnectedOpenData {
  key: string;
  email: string;
}
interface PendingConnect {
  verifier: string;
  state: string;
  returnTo: string;
}
const INVALID = 'OpenData connection did not match this tab. Connect again.';

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
function token(): string {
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
  return { verifier: value.verifier, state: value.state, returnTo: value.returnTo };
}
function returnedCode(value: unknown, state: string): string {
  if (!value || typeof value !== 'object' || !('state' in value) || value.state !== state)
    throw new ConnectError(INVALID);
  if ('error' in value && value.error)
    throw new ConnectError(
      value.error === 'access_denied'
        ? "You didn't connect OpenData."
        : 'OpenData refused the connection. Connect again.',
    );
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
    let body: unknown;
    try {
      body = await response.json();
    } catch (cause) {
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
    if (
      !body ||
      typeof body !== 'object' ||
      !('key' in body) ||
      typeof body.key !== 'string' ||
      !/^od_live_[A-Za-z0-9]{32}$/.test(body.key) ||
      !('email' in body) ||
      typeof body.email !== 'string' ||
      !body.email.trim()
    )
      throw new ConnectError('OpenData returned no usable key or account email. Connect again.');
    return { key: body.key, email: body.email };
  } catch (cause) {
    if (signal?.aborted) throw signal.reason;
    if (cause instanceof ConnectError) throw cause;
    throw new ConnectError('Couldn’t reach OpenData. Connect again.', { cause });
  }
}

/** Opens synchronously so the click's activation permits a popup. Cancel and window close abort. */
export async function connectInPopup(signal: AbortSignal): Promise<ConnectedOpenData> {
  signal.throwIfAborted();
  sessionStorage.removeItem(CONNECT_SESSION);
  sessionStorage.removeItem(CONNECT_CALLBACK);
  const popup = window.open('about:blank', '_blank', 'popup,width=600,height=760');
  if (!popup) throw new ConnectPopupBlockedError('Allow popups or connect OpenData in this tab.');
  const pending = { verifier: token(), state: token(), returnTo: location.href };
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
      const receive = (event: MessageEvent<unknown>) => {
        if (event.origin === location.origin && event.source === popup) finish(event.data);
      };
      const abort = () => reject(signal.reason);
      window.addEventListener('message', receive);
      signal.addEventListener('abort', abort, { once: true });
      channel.onmessage = ({ data }: MessageEvent<unknown>) => finish(data);
      const closed = window.setInterval(() => {
        // Auth pages can sever the opener with COOP while their window is still open.
        // Treat a closed proxy as cancellation only once focus returns to OpenStudio.
        if (popup.closed && document.hasFocus())
          reject(new DOMException('OpenData connection cancelled.', 'AbortError'));
      }, 500);
      cleanup = () => {
        clearInterval(closed);
        window.removeEventListener('message', receive);
        signal.removeEventListener('abort', abort);
      };
    });
    popup.location.href = url.href;
    return await exchange(await code, pending.verifier, signal);
  } finally {
    cleanup();
    channel.close();
    popup.close();
  }
}

/** Saves the verifier before navigating; callers save their pending request first. */
export async function connectInThisTab(returnTo: string): Promise<void> {
  let destination: URL;
  try {
    destination = new URL(returnTo, location.href);
  } catch (cause) {
    throw new ConnectError('The return address is invalid. Connect again.', { cause });
  }
  if (destination.origin !== location.origin)
    throw new ConnectError('Return to OpenStudio on this address after connecting.');
  const pending = { verifier: token(), state: token(), returnTo: destination.href };
  const url = await authorizationUrl(pending);
  sessionStorage.removeItem(CONNECT_CALLBACK);
  sessionStorage.setItem(CONNECT_SESSION, JSON.stringify(pending));
  location.assign(url.href);
}

/** Consumes the callback exactly once, including refused and malformed handshakes. */
export async function finishConnectInThisTab(): Promise<ConnectedOpenData | null> {
  const saved = sessionStorage.getItem(CONNECT_SESSION);
  const callback = sessionStorage.getItem(CONNECT_CALLBACK);
  sessionStorage.removeItem(CONNECT_SESSION);
  sessionStorage.removeItem(CONNECT_CALLBACK);
  if (!saved && !callback) return null;
  if (!saved || !callback)
    throw new ConnectError('OpenData connection was incomplete. Connect again.');
  const pending = pendingConnect(readJson(saved));
  return exchange(returnedCode(readJson(callback), pending.state), pending.verifier);
}
