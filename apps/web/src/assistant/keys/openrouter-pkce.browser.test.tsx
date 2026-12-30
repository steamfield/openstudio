/** Exercises the public sign-in contract with real browser cryptography and session storage. */

import { logOpenAi, OPENROUTER_BASE, openAiRoute } from '@openstudio/test-network/openai';
import { HttpResponse } from 'msw';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { network } from '../../test/network/browser';
import { finishSignInInThisTab, SignInError, signInInThisTab } from './openrouter-pkce';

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
});

/** Answers OpenRouter's key exchange with `answer` and logs what the app sent it. */
function answerExchange(answer: Parameters<typeof openAiRoute>[1]) {
  network.use(openAiRoute('/auth/keys', answer, OPENROUTER_BASE));
  return logOpenAi(network, [OPENROUTER_BASE]);
}

test('same-tab exchange returns the key once, posts the verifier, and clears only sign-in storage', async () => {
  saveCallback();
  sessionStorage.setItem('unrelated', 'keep');
  const log = answerExchange(() => HttpResponse.json({ key: 'test-exchanged-key' }));
  expect(await finishSignInInThisTab()).toBe('test-exchanged-key');
  expect(await log.sent()).toEqual([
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
  { error: 'access_denied', state: 'another-state' },
  { code: 42, state: pending.state },
  null,
])('invalid callback %j refuses before exchange and clears the handshake', async (callback) => {
  saveCallback(callback);
  const log = answerExchange(() => HttpResponse.json({ key: 'wrong-key' }));
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('OpenRouter sign-in did not match this tab. Start sign-in again.'),
  );
  expect({ exchanged: (await log.sent()).length > 0, storage: storageContents() }).toEqual({
    exchanged: false,
    storage: {},
  });
});

test.each([
  { code: '', state: pending.state },
  { state: pending.state },
  { state: pending.state, error: 'access_denied', code: 'ignored' },
])(
  'a matching callback without approval %j clears the handshake without exchanging',
  async (callback) => {
    saveCallback(callback);
    const log = answerExchange(() => HttpResponse.json({ key: 'wrong-key' }));
    await expect(finishSignInInThisTab()).rejects.toThrow(
      new SignInError('OpenRouter wasn’t connected. Start sign-in again.'),
    );
    expect(storageContents()).toEqual({});
    expect(await log.sent()).toEqual([]);
  },
);

test.each([SESSION, CALLBACK])(
  'an incomplete handshake missing %s is cleared and refused',
  async (missing) => {
    saveCallback();
    sessionStorage.removeItem(missing);
    await expect(finishSignInInThisTab()).rejects.toThrow(
      new SignInError('OpenRouter sign-in was incomplete. Start sign-in again.'),
    );
    expect(storageContents()).toEqual({});
  },
);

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
  answerExchange(() =>
    HttpResponse.json({ error: { message: 'Authorization code expired.' } }, { status: 400 }),
  );
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('Authorization code expired.'),
  );
  expect(storageContents()).toEqual({});
});

test('a network failure keeps its cause and clears sign-in storage', async () => {
  saveCallback();
  // MSW can't serve this: its dropped connection rejects `fetch` with an error the library builds,
  // so only a stubbed `fetch` that throws a known TypeError proves the app rethrows that very cause.
  const cause = new TypeError('Network unavailable');
  vi.stubGlobal('fetch', async () => {
    throw cause;
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const failure = await finishSignInInThisTab().catch((error: unknown) => error);
  expect(failure).toBe(cause);
  expect(storageContents()).toEqual({});
});

test.each([{}, { key: '' }, { key: 5 }, null])(
  'a successful exchange without a usable key %j is refused',
  async (body) => {
    saveCallback();
    answerExchange(() => HttpResponse.json(body));
    await expect(finishSignInInThisTab()).rejects.toThrow(
      new SignInError('OpenRouter returned no key. Start sign-in again.'),
    );
    expect(storageContents()).toEqual({});
  },
);

test('malformed saved JSON is surfaced after clearing the handshake', async () => {
  saveCallback();
  sessionStorage.setItem(SESSION, '{');
  await expect(finishSignInInThisTab()).rejects.toThrow(
    new SignInError('OpenRouter sign-in could not be read. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});

function sandboxSignIn(limits = 'DEFAULT_SIGN_IN_LIMITS', aborted = false) {
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts', 'allow-same-origin');
  let answer: unknown;
  function receive(event: MessageEvent<unknown>) {
    if (event.source === frame.contentWindow) answer = event.data;
  }
  window.addEventListener('message', receive);
  onTestFinished(() => {
    window.removeEventListener('message', receive);
    frame.remove();
  });
  frame.srcdoc = `<script type="module">
    try {
      const { signInWithPopup, DEFAULT_SIGN_IN_LIMITS } = await import(
        '${new URL('/src/assistant/keys/openrouter-pkce.ts', location.href)}');
      const controller = new AbortController();
      if (${aborted}) controller.abort(new DOMException('Sign-in cancelled.', 'AbortError'));
      await signInWithPopup(${limits}, controller.signal);
      parent.postMessage({name:'unexpected-success'},parent.location.origin);
    } catch(error) {
      parent.postMessage({name:error.name,message:error.message},parent.location.origin);
    }
  </script>`;
  document.body.append(frame);
  return () => answer;
}

test.each([
  { limitUsd: 0, expiresInDays: 30 },
  { limitUsd: 1_000_000, expiresInDays: 30 },
  { limitUsd: 1.123, expiresInDays: 30 },
  { limitUsd: Number.NaN, expiresInDays: 30 },
  { limitUsd: 10, expiresInDays: 2 },
])('invalid limits %j refuse before opening a popup or navigating', async (limits) => {
  await expect(signInInThisTab(limits, location.href)).rejects.toThrow(
    new SignInError('Choose a positive credit limit and a supported OpenRouter expiry.'),
  );
  const answer = sandboxSignIn(
    `{limitUsd:${limits.limitUsd},expiresInDays:${limits.expiresInDays}}`,
  );
  await expect.poll(answer).toEqual({
    name: 'SignInError',
    message: 'Choose a positive credit limit and a supported OpenRouter expiry.',
  });
});

test('sandbox popup blocking reports the fallback error', async () => {
  await expect.poll(sandboxSignIn()).toEqual({
    name: 'PopupBlockedError',
    message: 'Allow popups or open OpenRouter in this tab.',
  });
});

test('an aborted sign-in refuses before opening a popup', async () => {
  await expect.poll(sandboxSignIn('DEFAULT_SIGN_IN_LIMITS', true)).toEqual({
    name: 'AbortError',
    message: 'Sign-in cancelled.',
  });
});

test('a foreign return address is refused before navigation or storage', async () => {
  await expect(
    signInInThisTab({ limitUsd: 10, expiresInDays: 30 }, 'https://example.com'),
  ).rejects.toThrow(new SignInError('Return to an OpenStudio page on this address after sign-in.'));
  expect(storageContents()).toEqual({});
});

test('a malformed return address has a typed refusal before storage', async () => {
  await expect(signInInThisTab({ limitUsd: 10, expiresInDays: 30 }, 'http://[')).rejects.toThrow(
    new SignInError('The return address is invalid. Start sign-in again.'),
  );
  expect(storageContents()).toEqual({});
});

test.each([
  [400, 'OpenRouter refused sign-in (HTTP 400). Start sign-in again.'],
  [200, 'OpenRouter returned no key. Start sign-in again.'],
])('an HTTP %s non-JSON exchange has its own refusal', async (status, message) => {
  saveCallback();
  answerExchange(() => new HttpResponse('<html>Unavailable</html>', { status }));
  await expect(finishSignInInThisTab()).rejects.toThrow(new SignInError(message));
  expect(storageContents()).toEqual({});
});

function callbackFrame(query: string) {
  const frame = document.createElement('iframe');
  frame.title = 'OpenRouter callback';
  frame.src = new URL(`/openrouter-callback.html?${query}`, location.href).href;
  document.body.append(frame);
  onTestFinished(() => frame.remove());
  return page.frameLocator(page.getByTitle('OpenRouter callback'));
}

test.each(['error=access_denied', 'code=missing-state'])(
  'callback %s offers the editor link and broadcasts nothing',
  async (query) => {
    const state = new URLSearchParams(query).get('state') ?? 'null';
    const messages: unknown[] = [];
    const channel = new BroadcastChannel(`openstudio-openrouter-${state}`);
    channel.onmessage = (event) => messages.push(event.data);
    onTestFinished(() => channel.close());
    const callback = callbackFrame(query);
    await expect
      .element(callback.getByRole('status'))
      .toHaveTextContent(
        'OpenRouter did not return a code and state. Return to OpenStudio to start sign-in again.',
      );
    await expect
      .element(callback.getByRole('link', { name: 'Return to OpenStudio' }))
      .toHaveAttribute('href', './');
    const sentinel = new BroadcastChannel(`openstudio-openrouter-${state}`);
    sentinel.postMessage('callback-finished');
    sentinel.close();
    await expect.poll(() => messages).toEqual(['callback-finished']);
  },
);

test.each([
  [
    'denial with wrong state',
    'state=unexpected-state&error=access_denied',
    JSON.stringify(pending),
    'OpenRouter sign-in did not match this tab. Return to OpenStudio to start sign-in again.',
    pending.returnTo,
  ],
  [
    'wrong state',
    'code=returned-code&state=wrong-state',
    JSON.stringify(pending),
    'OpenRouter sign-in did not match this tab. Return to OpenStudio to start sign-in again.',
    pending.returnTo,
  ],
  [
    'foreign return address',
    'code=returned-code&state=expected-state',
    JSON.stringify({ ...pending, returnTo: 'https://example.com' }),
    'The saved return address is invalid. Return to OpenStudio to start sign-in again.',
    './',
  ],
  [
    'unreadable handshake',
    'code=returned-code&state=expected-state',
    '{',
    'OpenRouter sign-in could not finish. Return to OpenStudio and start sign-in again from there.',
    './',
  ],
])('callback failure with %s links back', async (_reason, query, saved, message, returnTo) => {
  sessionStorage.setItem(SESSION, saved);
  const callback = callbackFrame(query);
  await expect.element(callback.getByRole('status')).toHaveTextContent(message);
  await expect
    .element(callback.getByRole('link', { name: 'Return to OpenStudio' }))
    .toHaveAttribute('href', returnTo);
});
