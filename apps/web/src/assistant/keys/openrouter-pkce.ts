/** Starts OpenRouter PKCE sign-in and exchanges callbacks without persisting the key. */

import {
  OPENROUTER_CALLBACK_KEY as CALLBACK,
  OPENROUTER_CHANNEL_PREFIX as CHANNEL,
  OPENROUTER_SESSION_KEY as SESSION,
} from './openrouter-names';

const EXPIRATIONS: Readonly<Record<number, string>> = {
  1: '1-day',
  7: '7-days',
  30: '30-days',
  90: '90-days',
  180: '180-days',
  365: '1-year',
};
/** The setup card’s initial credit limit and expiry, which the author can change. */
export const DEFAULT_SIGN_IN_LIMITS: SignInLimits = { limitUsd: 10, expiresInDays: 30 };

/** The prefilled credit limit and lifetime the author can change at OpenRouter. */
export interface SignInLimits {
  /** Positive USD below 1,000,000, with at most two decimal places. */
  limitUsd: number;
  /** One of 1, 7, 30, 90, 180, or 365 days, matching OpenRouter’s expiry choices. */
  expiresInDays: number;
}

/** Signals that the browser refused to open the sign-in window. */
export class PopupBlockedError extends Error {
  name = 'PopupBlockedError';
}

/** Reports a refused or invalid sign-in with a message suitable for the setup card. */
export class SignInError extends Error {
  name = 'SignInError';
}

interface PendingSignIn {
  verifier: string;
  state: string;
  returnTo: string;
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

function readPending(value: unknown): PendingSignIn {
  if (
    !value ||
    typeof value !== 'object' ||
    !('verifier' in value) ||
    typeof value.verifier !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value.verifier) ||
    !('state' in value) ||
    typeof value.state !== 'string' ||
    !value.state ||
    !('returnTo' in value) ||
    typeof value.returnTo !== 'string'
  )
    throw new SignInError('The saved OpenRouter sign-in is invalid. Start sign-in again.');
  return { verifier: value.verifier, state: value.state, returnTo: value.returnTo };
}

function readSavedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
    throw new SignInError('OpenRouter sign-in could not be read. Start sign-in again.', { cause });
  }
}

function validateLimits(limits: SignInLimits): void {
  if (
    !limits ||
    !Number.isFinite(limits.limitUsd) ||
    limits.limitUsd <= 0 ||
    limits.limitUsd >= 1_000_000 ||
    Math.round(limits.limitUsd * 100) / 100 !== limits.limitUsd ||
    !EXPIRATIONS[limits.expiresInDays]
  ) {
    throw new SignInError('Choose a positive credit limit and a supported OpenRouter expiry.');
  }
}

async function authorizationUrl(
  limits: SignInLimits,
  pending: Pick<PendingSignIn, 'verifier' | 'state'>,
): Promise<URL> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
  const url = new URL('https://openrouter.ai/auth');
  url.search = new URLSearchParams({
    callback_url: new URL('openrouter-callback.html', new URL('.', location.href)).href,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
    limit: String(limits.limitUsd),
    expiration: EXPIRATIONS[limits.expiresInDays],
    key_label: 'OpenStudio',
    state: pending.state,
  }).toString();
  return url;
}

async function readExchangeResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
    const message = response.ok
      ? 'OpenRouter returned no key. Start sign-in again.'
      : `OpenRouter refused sign-in (HTTP ${response.status}). Start sign-in again.`;
    throw new SignInError(message, { cause });
  }
}

async function exchange(code: string, verifier: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    signal,
  });
  const body = await readExchangeResponse(response);
  if (!response.ok) {
    const message =
      body &&
      typeof body === 'object' &&
      'error' in body &&
      body.error &&
      typeof body.error === 'object' &&
      'message' in body.error &&
      typeof body.error.message === 'string'
        ? body.error.message
        : 'OpenRouter refused sign-in. Start sign-in again.';
    throw new SignInError(message);
  }
  if (
    !body ||
    typeof body !== 'object' ||
    !('key' in body) ||
    typeof body.key !== 'string' ||
    !body.key.trim()
  ) {
    throw new SignInError('OpenRouter returned no key. Start sign-in again.');
  }
  return body.key;
}

const NOT_CONNECTED = 'OpenRouter wasn’t connected. Start sign-in again.';

function callbackCode(data: object) {
  if ('error' in data || !('code' in data) || typeof data.code !== 'string') return;
  if (data.code.trim()) return data.code;
}

function waitForCode(
  channel: BroadcastChannel,
  state: string,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    function abort() {
      channel.close();
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== 'object' || !('state' in data) || data.state !== state) return;
      signal.removeEventListener('abort', abort);
      channel.close();
      const code = callbackCode(data);
      if (code) resolve(code);
      else reject(new SignInError(NOT_CONNECTED));
    };
    if (signal.aborted) abort();
  });
}

/**
 * Opens sign-in while the click still has browser activation, then returns the exchanged key.
 * @remarks The promise settles on a callback or abort. A closed popup cannot be detected:
 * COOP severs the opener, making popup.closed read true. The caller must offer Cancel
 * and abort before starting another sign-in.
 * @throws {PopupBlockedError} When the browser blocks the popup.
 * @throws {SignInError} When limits or the provider response are invalid, unreadable, or refused.
 * @throws {DOMException} When aborted, browser storage is unavailable, or cryptography fails.
 * @throws {TypeError} When networking fails.
 */
export async function signInWithPopup(limits: SignInLimits, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  validateLimits(limits);
  sessionStorage.removeItem(SESSION);
  sessionStorage.removeItem(CALLBACK);
  const popup = window.open('about:blank', '_blank', 'popup,width=600,height=760');
  if (!popup) throw new PopupBlockedError('Allow popups or open OpenRouter in this tab.');
  const pending = { verifier: randomToken(), state: randomToken() };
  const channel = new BroadcastChannel(CHANNEL + pending.state);
  try {
    const url = await authorizationUrl(limits, pending);
    signal.throwIfAborted();
    popup.location.href = url.href;
    const code = await waitForCode(channel, pending.state, signal);
    return await exchange(code, pending.verifier, signal);
  } finally {
    channel.close();
    popup.close();
  }
}

/**
 * Stores the handshake and starts same-tab navigation after the caller saves the chart.
 * @throws {SignInError} When limits or the return URL are invalid.
 * @throws {DOMException} When storage or browser cryptography is unavailable.
 */
export async function signInInThisTab(limits: SignInLimits, returnTo: string): Promise<void> {
  validateLimits(limits);
  let destination: URL;
  try {
    destination = new URL(returnTo, location.href);
  } catch (cause) {
    throw new SignInError('The return address is invalid. Start sign-in again.', { cause });
  }
  if (destination.origin !== location.origin) {
    throw new SignInError('Return to an OpenStudio page on this address after sign-in.');
  }
  const pending = { verifier: randomToken(), state: randomToken(), returnTo: destination.href };
  const url = await authorizationUrl(limits, pending);
  sessionStorage.removeItem(CALLBACK);
  sessionStorage.setItem(SESSION, JSON.stringify(pending));
  location.assign(url.href);
}

/**
 * Finishes a same-tab callback once, clearing the handshake even when exchange fails.
 * @returns The exchanged key, or null when no same-tab sign-in is pending.
 * @throws {SignInError} When saved state or the response is unreadable, invalid, mismatched, or refused.
 * @throws {DOMException} When browser storage is unavailable.
 * @throws {TypeError} When networking fails.
 */
export async function finishSignInInThisTab(): Promise<string | null> {
  const saved = sessionStorage.getItem(SESSION);
  const callback = sessionStorage.getItem(CALLBACK);
  sessionStorage.removeItem(SESSION);
  sessionStorage.removeItem(CALLBACK);
  if (!saved && !callback) return null;
  if (!saved || !callback)
    throw new SignInError('OpenRouter sign-in was incomplete. Start sign-in again.');
  const pending = readPending(readSavedJson(saved));
  const received = readSavedJson(callback);
  if (
    !received ||
    typeof received !== 'object' ||
    !('state' in received) ||
    received.state !== pending.state ||
    ('code' in received && typeof received.code !== 'string')
  ) {
    throw new SignInError('OpenRouter sign-in did not match this tab. Start sign-in again.');
  }
  const code = callbackCode(received);
  if (!code) throw new SignInError(NOT_CONNECTED);
  return exchange(code, pending.verifier);
}
