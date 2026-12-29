/** Public handshake contract with real browser crypto and only the external window/network faked. */
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { OD_KEY } from '../test/find-data';
import { stubOpenData } from '../test/opendata';
import {
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
  watchConnectConsole,
} from '../test/opendata-connect';
import { ConnectError, connectInPopup, connectInThisTab, finishConnectInThisTab } from './connect';
import { CONNECT_CALLBACK, CONNECT_CHANNEL, CONNECT_SESSION } from './connect-names';

afterEach(() => sessionStorage.clear());

test('builds the connect URL with S256, a 43-character challenge, callback and random state', async () => {
  const network = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
  const popup = fakeOpenDataPopup();
  const controller = new AbortController();
  const result = connectInPopup(controller.signal).catch((cause: unknown) => cause);
  const url = await popup.address;
  expect({
    origin: url.origin,
    path: url.pathname,
    parameters: Object.fromEntries(url.searchParams),
  }).toEqual({
    origin: 'https://tryopendata.ai',
    path: '/connect',
    parameters: {
      app: 'OpenStudio',
      callback_url: new URL('opendata-callback.html', new URL('.', location.href)).href,
      code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
      state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    },
  });
  await popup.reply();
  expect(await result).toEqual({ key: OD_KEY, email: 'author@example.com' });
  const body = network.requests[0]?.body;
  if (
    !body ||
    typeof body !== 'object' ||
    !('code_verifier' in body) ||
    typeof body.code_verifier !== 'string'
  )
    throw new Error('Missing exchanged verifier');
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(body.code_verifier),
  );
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  expect(url.searchParams.get('code_challenge')).toBe(challenge);
});

test.each([400, 409, 429])(
  'HTTP %s preserves OpenData detail and consumes the callback once',
  async (status) => {
    const consoleWatch = watchConnectConsole();
    savedOpenDataReturn();
    stubOpenData({
      '/v1/auth/app-keys': () =>
        Response.json({ detail: `OpenData refusal ${status}` }, { status }),
    });
    await expect(finishConnectInThisTab()).rejects.toThrow(
      new ConnectError(`OpenData refusal ${status}`),
    );
    expect(sessionStorage.getItem(CONNECT_SESSION)).toBeNull();
    expect(sessionStorage.getItem(CONNECT_CALLBACK)).toBeNull();
    expect(await finishConnectInThisTab()).toBeNull();
    consoleWatch.expectPrivate('a'.repeat(43));
  },
);

test('network failure is typed and consumes the handshake', async () => {
  const consoleWatch = watchConnectConsole();
  savedOpenDataReturn();
  stubOpenData({
    '/v1/auth/app-keys': () => {
      throw new TypeError('Failed to fetch');
    },
  });
  await expect(finishConnectInThisTab()).rejects.toThrow(
    new ConnectError('Couldn’t reach OpenData. Connect again.'),
  );
  expect(await finishConnectInThisTab()).toBeNull();
  consoleWatch.expectPrivate('a'.repeat(43));
});

test.each([null, {}, { code: 5, state: 'saved-state' }, { code: 'code', state: 'wrong' }])(
  'invalid returned query %j is refused before exchange',
  async (callback) => {
    savedOpenDataReturn(undefined, callback);
    const { requests } = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
    await expect(finishConnectInThisTab()).rejects.toBeInstanceOf(ConnectError);
    expect(requests).toEqual([]);
    expect(await finishConnectInThisTab()).toBeNull();
  },
);

test.each(['{', 'null', '{}', '{"verifier":3,"state":"s","returnTo":"/"}'])(
  'invalid saved handshake %s is consumed without exchanging',
  async (saved) => {
    savedOpenDataReturn();
    sessionStorage.setItem(CONNECT_SESSION, saved);
    const { requests } = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
    await expect(finishConnectInThisTab()).rejects.toBeInstanceOf(ConnectError);
    expect(requests).toEqual([]);
    expect(await finishConnectInThisTab()).toBeNull();
  },
);

test.each([{ key: 'bad', email: 'author@example.com' }, { email: 'author@example.com' }, null])(
  'exchange response %j without a usable key gets a typed refusal',
  async (body) => {
    savedOpenDataReturn();
    stubOpenData({ '/v1/auth/app-keys': () => Response.json(body, { status: 201 }) });
    await expect(finishConnectInThisTab()).rejects.toThrow(
      new ConnectError('OpenData returned no usable key. Connect again.'),
    );
  },
);

// OpenData sends "" for an account whose sign-in carries no email address.
test.each([
  { key: OD_KEY, email: '' },
  { key: OD_KEY, email: '  ' },
  { key: OD_KEY, email: 1 },
  { key: OD_KEY },
])('exchange response %j without an account email still connects', async (body) => {
  savedOpenDataReturn();
  stubOpenData({ '/v1/auth/app-keys': () => Response.json(body, { status: 201 }) });
  expect(await finishConnectInThisTab()).toEqual({ key: OD_KEY, email: '' });
});

test('foreign return URLs are refused before storing a handshake', async () => {
  await expect(connectInThisTab('https://example.com/')).rejects.toBeInstanceOf(ConnectError);
  expect(Object.entries(sessionStorage)).toEqual([]);
});

test('a 502 HTML refusal preserves the HTTP status without logging credentials', async () => {
  const consoleWatch = watchConnectConsole();
  savedOpenDataReturn();
  stubOpenData({
    '/v1/auth/app-keys': () => new Response('<html>Bad gateway</html>', { status: 502 }),
  });
  await expect(finishConnectInThisTab()).rejects.toThrow(
    new ConnectError('OpenData refused the connection (HTTP 502). Connect again.'),
  );
  consoleWatch.expectPrivate('a'.repeat(43));
});

function callbackFrame(query: string) {
  const frame = document.createElement('iframe');
  frame.title = 'OpenData callback';
  frame.src = new URL(`/opendata-callback.html?${query}`, location.href).href;
  document.body.append(frame);
  onTestFinished(() => frame.remove());
  return page.frameLocator(page.getByTitle('OpenData callback'));
}

test('the popup callback broadcasts only its query', async () => {
  const messages: unknown[] = [];
  const channel = new BroadcastChannel(`${CONNECT_CHANNEL}popup-state`);
  channel.onmessage = ({ data }: MessageEvent<unknown>) => messages.push(data);
  onTestFinished(() => channel.close());
  const callback = callbackFrame('code=returned-code&state=popup-state');
  await expect
    .element(callback.getByRole('status'))
    .toHaveTextContent('OpenData returned. You can close this window.');
  await expect
    .poll(() => messages)
    .toEqual([{ code: 'returned-code', state: 'popup-state', error: null }]);
  expect(Object.entries(sessionStorage)).toEqual([]);
});

test('a same-tab denial without state returns to the originating surface for its refusal', async () => {
  const returnTo = new URL('/opendata-return.html', location.href).href;
  sessionStorage.setItem(
    CONNECT_SESSION,
    JSON.stringify({ verifier: 'v'.repeat(43), state: 'expected', returnTo }),
  );
  callbackFrame('error=access_denied');
  await expect
    .poll(() => sessionStorage.getItem(CONNECT_CALLBACK))
    .toBe(JSON.stringify({ code: null, state: null, error: 'access_denied' }));
  await expect(finishConnectInThisTab()).rejects.toThrow(
    new ConnectError('OpenData connection did not match this tab. Connect again.'),
  );
  expect(sessionStorage.getItem(CONNECT_SESSION)).toBeNull();
  expect(sessionStorage.getItem(CONNECT_CALLBACK)).toBeNull();
  await expect
    .poll(() => {
      const frame = page.getByTitle('OpenData callback').element() as HTMLIFrameElement;
      return frame.contentWindow?.location.href;
    })
    .toBe(returnTo);
});

test('a callback with browser storage blocked shows the return link', async () => {
  const frame = document.createElement('iframe');
  frame.title = 'Storage-blocked OpenData callback';
  frame.srcdoc = `<p role="status">Finishing OpenData connection.</p>
    <a hidden>Return to OpenStudio</a>
    <script>Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage blocked', 'SecurityError'); } });</script>
    <script type="module" src="${new URL('/src/opendata/opendata-callback.ts', location.href).href}"></script>`;
  document.body.append(frame);
  onTestFinished(() => frame.remove());
  const callback = page.frameLocator(page.getByTitle('Storage-blocked OpenData callback'));
  await expect
    .element(callback.getByRole('status'))
    .toHaveTextContent('OpenData could not return to OpenStudio. Return and connect again.');
  await expect.element(callback.getByRole('link', { name: 'Return to OpenStudio' })).toBeVisible();
});

test('popup connect works when browser storage cleanup is blocked', async () => {
  stubOpenData({ '/v1/auth/app-keys': connectedResponse });
  const popup = fakeOpenDataPopup();
  const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new DOMException('Storage blocked', 'SecurityError');
  });
  onTestFinished(() => remove.mockRestore());
  const result = connectInPopup(new AbortController().signal);
  const reply = popup.reply();
  expect(await result).toEqual({ key: OD_KEY, email: 'author@example.com' });
  await reply;
});

test('blocked same-tab storage tells the author to allow popups before connecting again', async () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage blocked', 'SecurityError');
  });
  onTestFinished(() => blocked.mockRestore());
  await expect(connectInThisTab(location.href)).rejects.toThrow(
    new ConnectError(
      'This browser could not save the connection. Allow popups for this site and connect again.',
    ),
  );
  expect(Object.fromEntries(Object.entries(sessionStorage))).toEqual({});
});

test('replaying an approved callback cannot exchange the same code twice', async () => {
  savedOpenDataReturn();
  const { requests } = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
  expect(await finishConnectInThisTab()).toEqual({ key: OD_KEY, email: 'author@example.com' });
  sessionStorage.setItem(
    CONNECT_CALLBACK,
    JSON.stringify({ code: 'returned-code', state: 'saved-state' }),
  );
  await expect(finishConnectInThisTab()).rejects.toThrow(
    new ConnectError('OpenData connection was incomplete. Connect again.'),
  );
  expect(requests.map((r) => r.body)).toEqual([
    { code: 'returned-code', code_verifier: 'a'.repeat(43) },
  ]);
  expect(await finishConnectInThisTab()).toBeNull();
});
