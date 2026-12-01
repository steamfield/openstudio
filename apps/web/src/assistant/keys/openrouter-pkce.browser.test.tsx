/** Exercises the public sign-in contract with real browser cryptography and session storage. */

import { afterEach, expect, test, vi } from 'vitest';
import {
  finishSignInInThisTab,
  SignInError,
  signInInThisTab,
  signInWithPopup,
} from './openrouter-pkce';

const SESSION = 'openstudio-openrouter-signin';
const CALLBACK = 'openstudio-openrouter-callback';
const verifier = 'a'.repeat(43);
const pending = { verifier, state: 'expected-state', returnTo: location.href };

function saveCallback(callback: unknown = { code: 'returned-code', state: pending.state }) {
  sessionStorage.setItem(SESSION, JSON.stringify(pending));
  sessionStorage.setItem(CALLBACK, JSON.stringify(callback));
}

function storageContents() {
  return Object.fromEntries(Object.entries(sessionStorage));
}

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

test('same-tab exchange returns the key once, posts the verifier, and clears only sign-in storage', async () => {
  saveCallback();
  sessionStorage.setItem('unrelated', 'keep');
  const requests: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: unknown;
  }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push({
      url,
      method: init.method!,
      headers: Object.fromEntries(new Headers(init.headers)),
      body: JSON.parse(String(init.body)),
    });
    return Response.json({ key: 'test-exchanged-key' });
  });
  expect(await finishSignInInThisTab()).toBe('test-exchanged-key');
  expect(requests).toEqual([
    {
      url: 'https://openrouter.ai/api/v1/auth/keys',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { code: 'returned-code', code_verifier: verifier, code_challenge_method: 'S256' },
    },
  ]);
  expect(storageContents()).toEqual({ unrelated: 'keep' });
  expect(await finishSignInInThisTab()).toBeNull();
});

test.each([
  { code: 'returned-code', state: 'another-state' },
  { code: '', state: pending.state },
  { code: 42, state: pending.state },
  { state: pending.state },
  null,
])('invalid callback %j refuses before exchange and clears the handshake', async (callback) => {
  saveCallback(callback);
  let exchanged = false;
  vi.stubGlobal('fetch', async () => {
    exchanged = true;
    return Response.json({ key: 'wrong-key' });
  });
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('OpenRouter sign-in did not match this tab. Start sign-in again.'),
  );
  expect({ exchanged, storage: storageContents() }).toEqual({ exchanged: false, storage: {} });
});

test.each([
  SESSION,
  CALLBACK,
])('an incomplete handshake missing %s is cleared and refused', async (missing) => {
  saveCallback();
  sessionStorage.removeItem(missing);
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('OpenRouter sign-in was incomplete. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});

test.each([
  { verifier: '', state: pending.state, returnTo: location.href },
  { verifier: 42, state: pending.state, returnTo: location.href },
  { verifier, state: '', returnTo: location.href },
  null,
])('invalid saved handshake %j is refused and cleared', async (saved) => {
  saveCallback();
  sessionStorage.setItem(SESSION, JSON.stringify(saved));
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('The saved OpenRouter sign-in is invalid. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});

test('a provider refusal preserves OpenRouter’s message and clears sign-in storage', async () => {
  saveCallback();
  vi.stubGlobal('fetch', async () =>
    Response.json({ error: { message: 'Authorization code expired.' } }, { status: 400 }),
  );
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('Authorization code expired.'),
  );
  expect(storageContents()).toEqual({});
});

test('a network failure keeps its cause and clears sign-in storage', async () => {
  saveCallback();
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Network unavailable');
  });
  await expect(finishSignInInThisTab()).rejects.toThrow(new TypeError('Network unavailable'));
  expect(storageContents()).toEqual({});
});

test.each([
  {},
  { key: '' },
  { key: 5 },
  null,
])('a successful exchange without a usable key %j is refused', async (body) => {
  saveCallback();
  vi.stubGlobal('fetch', async () => Response.json(body));
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('OpenRouter returned no key. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});

test('malformed saved JSON is surfaced after clearing the handshake', async () => {
  saveCallback();
  sessionStorage.setItem(SESSION, '{');
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('OpenRouter sign-in could not be read. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});

test.each([
  { limitUsd: -1, expiresInDays: 30 },
  { limitUsd: 0, expiresInDays: 30 },
  { limitUsd: 1_000_000, expiresInDays: 30 },
  { limitUsd: 1.123, expiresInDays: 30 },
  { limitUsd: 10, expiresInDays: 2 },
  { limitUsd: Number.NaN, expiresInDays: 30 },
  { limitUsd: 10, expiresInDays: 0 },
  { limitUsd: 10, expiresInDays: Number.POSITIVE_INFINITY },
])('invalid limits %j refuse before navigation or storage', async (limits) => {
  await expect(signInInThisTab(limits, location.href)).rejects.toThrow(
    new SignInError('Choose a positive credit limit and a supported OpenRouter expiry.'),
  );
  expect(storageContents()).toEqual({});
});

test('a foreign return address is refused before navigation or storage', async () => {
  await expect(
    signInInThisTab({ limitUsd: 10, expiresInDays: 30 }, 'https://example.com'),
  ).rejects.toThrow(new SignInError('Return to an OpenStudio page on this address after sign-in.'));
  expect(storageContents()).toEqual({});
});

test('an aborted sign-in refuses before opening a popup', async () => {
  const controller = new AbortController();
  controller.abort(new DOMException('Sign-in cancelled.', 'AbortError'));
  await expect(
    signInWithPopup({ limitUsd: 10, expiresInDays: 30 }, controller.signal),
  ).rejects.toThrow(new DOMException('Sign-in cancelled.', 'AbortError'));
  expect(storageContents()).toEqual({});
});

test('a malformed return address has a typed refusal before storage', async () => {
  await expect(signInInThisTab({ limitUsd: 10, expiresInDays: 30 }, 'http://[')).rejects.toThrow(
    new SignInError('The return address is invalid. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});
