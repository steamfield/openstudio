/** The hook's public connection metadata, over the real app and key vault. */
import { expect, onTestFinished, test } from 'vitest';
import { StoreProvider } from '../app/StoreProvider';
import { forgetOpenDataKey, getOpenDataKey, keepOpenDataKey } from '../assistant/keys/vault';
import { saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { OD_KEY } from '../test/find-data';
import { accountsServer } from '../test/local-server';
import {
  discoverResponse,
  FAIR_MARKET_RENTS,
  signupRequiredResponse,
  stubOpenData,
} from '../test/opendata';
import {
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
} from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { CONNECT_CALLBACK, CONNECT_SESSION } from './connect-names';
import { useConnectOpenData } from './useConnectOpenData';

function ConnectionMetadata() {
  const connect = useConnectOpenData({ onConnected() {} });
  return (
    <>
      <output aria-label="OpenData connection metadata">{JSON.stringify(connect.line)}</output>
      <button type="button" onClick={() => void connect.refresh()}>
        Refresh connection metadata
      </button>
    </>
  );
}

test('initial and refreshed connection metadata contain no raw key', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  await keepOpenDataKey(OD_KEY, { remember: false, email: 'first@example.com' });
  const studio = await renderStudio();
  await studio.rerender(
    <StoreProvider>
      <ConnectionMetadata />
    </StoreProvider>,
  );
  const metadata = studio.getByRole('status', { name: 'OpenData connection metadata' });
  await expect.element(metadata).toHaveTextContent(
    JSON.stringify({
      label: `••••${OD_KEY.slice(-4)}`,
      remembered: false,
      email: 'first@example.com',
    }),
  );
  const second = `od_live_${'b'.repeat(32)}`;
  await keepOpenDataKey(second, { remember: false, email: 'second@example.com' });
  await studio.getByRole('button', { name: 'Refresh connection metadata', exact: true }).click();
  await expect
    .element(metadata)
    .toHaveTextContent(
      JSON.stringify({ label: '••••bbbb', remembered: false, email: 'second@example.com' }),
    );
});

test('returning without a callback removes abandoned verifier and resume state', async () => {
  const { CONNECT_SESSION, CONNECT_RESUME } = await import('./connect-names');
  sessionStorage.setItem(CONNECT_SESSION, JSON.stringify({ verifier: 'v'.repeat(43) }));
  sessionStorage.setItem(CONNECT_RESUME, JSON.stringify({ surface: 'search', question: 'rent' }));
  onTestFinished(() => sessionStorage.clear());
  const studio = await renderStudio({ hash: '#/new/find' });
  await expect.element(studio.getByRole('textbox', { name: 'Search public data' })).toBeVisible();
  await expect.poll(() => Object.fromEntries(Object.entries(sessionStorage))).toEqual({});
});

function savedSearch(overrides = {}) {
  savedOpenDataReturn();
  const saved = JSON.parse(sessionStorage.getItem(CONNECT_SESSION) ?? '{}');
  Object.assign(saved.attempt, overrides);
  sessionStorage.setItem(CONNECT_SESSION, JSON.stringify(saved));
}

test('leaving discovery cancels a same-tab exchange without restarting search', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  savedSearch();
  const answer = Promise.withResolvers<Response>();
  let exchange: AbortSignal | undefined;
  const network = stubOpenData({
    '/v1/auth/app-keys': (_, signal) => {
      exchange = signal;
      return answer.promise;
    },
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await expect
    .element(studio.getByText('Finishing OpenData connection', { exact: true }))
    .toBeVisible();
  await expect.poll(() => network.requests.map(({ path }) => path)).toEqual(['/v1/auth/app-keys']);
  location.hash = '#/';
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  answer.resolve(connectedResponse());
  await expect.poll(() => exchange?.aborted).toBe(true);
  expect(await getOpenDataKey()).toBeNull();
  expect(network.requests.map(({ path }) => path)).toEqual(['/v1/auth/app-keys']);
  expect(Object.fromEntries(Object.entries(sessionStorage))).toEqual({});
});

test.each([{ library: 'folder:other' }, { owner: 'other' }, { chartId: 'other' }, { id: 'other' }])(
  'a return for a different scope %j cannot exchange a code or reveal the question',
  async (scope) => {
    savedSearch(scope);
    const { requests } = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
    const studio = await renderStudio({ hash: '#/new/find' });
    const alert = studio.getByRole('alert');
    await alert.getByRole('button', { name: 'Details' }).click();
    await expect
      .element(
        alert.getByText('OpenData connection did not match this tab. Connect again.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect
      .element(studio.getByRole('textbox', { name: 'Search public data' }))
      .toHaveValue('');
    expect(requests).toEqual([]);
    expect(Object.entries(sessionStorage)).toEqual([]);
  },
);

async function waitingSearch(answer: (signal: AbortSignal) => Promise<Response> | Response) {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  const popup = fakeOpenDataPopup();
  const { requests } = stubOpenData({
    '/v1/discover/batch': (r) =>
      r.headers.authorization
        ? discoverResponse([FAIR_MARKET_RENTS])
        : signupRequiredResponse('https://tryopendata.ai/sign-up'),
    '/v1/auth/app-keys': (_, signal) => answer(signal),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent', empty: true });
  await studio.getByRole('button', { name: 'Sign up free' }).click();
  await popup.reply();
  await expect
    .poll(() => requests.map((r) => r.path))
    .toEqual(['/v1/discover/batch', '/v1/auth/app-keys']);
  return { studio, requests };
}

test('sign-out during exchange discards the returned key', async () => {
  const server = await accountsServer();
  const answer = Promise.withResolvers<Response>();
  const { studio, requests } = await waitingSearch(() => answer.promise);
  await server.signOut(server.accounts.admin.email);
  answer.resolve(connectedResponse());
  await expect
    .element(studio.getByText('OpenData didn’t finish connecting', { exact: true }))
    .toBeVisible();
  expect(await getOpenDataKey()).toBeNull();
  expect(requests.map((r) => r.path)).toEqual(['/v1/discover/batch', '/v1/auth/app-keys']);
});

test('an older popup reports the existing connection and searches with the newer key', async () => {
  const answer = Promise.withResolvers<Response>();
  const { studio, requests } = await waitingSearch(() => answer.promise);
  const key = `od_live_${'b'.repeat(32)}`;
  await keepOpenDataKey(key, { remember: true });
  answer.resolve(connectedResponse());
  await expect
    .element(studio.getByText('OpenData is already connected.', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name })).toBeVisible();
  expect(await getOpenDataKey()).toEqual({ key, label: '••••bbbb', remembered: true });
  expect(requests.map((r) => [r.path, r.headers.authorization])).toEqual([
    ['/v1/discover/batch', undefined],
    ['/v1/auth/app-keys', undefined],
    ['/v1/discover/batch', `Bearer ${key}`],
  ]);
});

test('Cancel during exchange aborts the request and leaves search disconnected', async () => {
  const answer = Promise.withResolvers<Response>();
  let exchange: AbortSignal | undefined;
  const { studio, requests } = await waitingSearch((signal) => {
    exchange = signal;
    return answer.promise;
  });
  await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
  answer.resolve(connectedResponse());
  await expect.poll(() => exchange?.aborted).toBe(true);
  await expect.element(studio.getByRole('button', { name: 'Sign up free' })).toBeEnabled();
  expect(await getOpenDataKey()).toBeNull();
  expect(requests.map((r) => r.path)).toEqual(['/v1/discover/batch', '/v1/auth/app-keys']);
});

test('a denied search return can retry the restored question in a new popup', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  savedSearch();
  sessionStorage.setItem(
    CONNECT_CALLBACK,
    JSON.stringify({ state: 'saved-state', error: 'access_denied' }),
  );
  const popup = fakeOpenDataPopup();
  const { requests } = stubOpenData({
    '/v1/auth/app-keys': connectedResponse,
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent%20by%20state' });
  await expect
    .element(studio.getByText('OpenData wasn’t connected.', { exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Connect again' }).click();
  await popup.reply();
  await expect.element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name })).toBeVisible();
  expect(requests.map((r) => r.body)).toEqual([
    { code: 'returned-code', code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) },
    { queries: ['rent by state'], limit_per_query: 10 },
  ]);
});

test('a signed-out popup cannot start an exchange', async () => {
  const server = await accountsServer();
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  const popup = fakeOpenDataPopup();
  const { requests } = stubOpenData({
    '/v1/discover/batch': () => signupRequiredResponse('https://tryopendata.ai/sign-up'),
    '/v1/auth/app-keys': connectedResponse,
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent', empty: true });
  await studio.getByRole('button', { name: 'Sign up free' }).click();
  await popup.address;
  await server.signOut(server.accounts.admin.email);
  await popup.reply();
  const alert = studio.getByRole('status', { name: 'Search status' }).getByRole('alert');
  await alert.getByRole('button', { name: 'Details' }).click();
  await expect
    .element(
      alert.getByText(
        'OpenStudio could not verify this session. Sign in and connect OpenData again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(requests.map((r) => r.path)).toEqual(['/v1/discover/batch']);
  expect(await getOpenDataKey()).toBeNull();
});

test('Connect again after a failed session check uses the search in the address', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  savedSearch({ owner: 'other' });
  const popup = fakeOpenDataPopup();
  const { requests } = stubOpenData({
    '/v1/auth/app-keys': connectedResponse,
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent%20by%20state' });
  const alert = studio.getByRole('alert');
  await alert.getByRole('button', { name: 'Details' }).click();
  await expect
    .element(
      alert.getByText('OpenData connection did not match this tab. Connect again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await alert.getByRole('button', { name: 'Connect again' }).click();
  await popup.reply();
  await expect.element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name })).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('rent by state');
  expect(requests.map((r) => r.body)).toEqual([
    { code: 'returned-code', code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) },
    { queries: ['rent by state'], limit_per_query: 10 },
  ]);
});

test('a popup can finish after this member signs back in before the tab refreshes', async () => {
  const server = await accountsServer();
  const answer = Promise.withResolvers<Response>();
  const { studio, requests } = await waitingSearch(() => answer.promise);
  await server.signIn(server.accounts.admin.email);
  answer.resolve(connectedResponse());
  await expect.element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name })).toBeVisible();
  expect(requests.map((r) => [r.path, r.headers.authorization])).toEqual([
    ['/v1/discover/batch', undefined],
    ['/v1/auth/app-keys', undefined],
    ['/v1/discover/batch', `Bearer ${OD_KEY}`],
  ]);
});

test('a popup cannot keep a key for another member signing in during exchange', async () => {
  const server = await accountsServer();
  const answer = Promise.withResolvers<Response>();
  const { studio, requests } = await waitingSearch(() => answer.promise);
  await server.signIn(server.accounts.member.email);
  answer.resolve(connectedResponse());
  await expect
    .element(studio.getByText('OpenData didn’t finish connecting', { exact: true }))
    .toBeVisible();
  expect(await getOpenDataKey()).toBeNull();
  expect(requests.map((r) => r.path)).toEqual(['/v1/discover/batch', '/v1/auth/app-keys']);
});

test('a member can start a popup after a chart save refreshes the session', async () => {
  const server = await accountsServer();
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  const popup = fakeOpenDataPopup();
  const { requests } = stubOpenData({
    '/v1/discover/batch': (r) =>
      r.headers.authorization
        ? discoverResponse([FAIR_MARKET_RENTS])
        : signupRequiredResponse('https://tryopendata.ai/sign-up'),
    '/v1/auth/app-keys': connectedResponse,
  });
  const studio = await renderStudio();
  await server.signIn(server.accounts.admin.email);
  await renameDocument(studio, 'After renewal');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  location.hash = '#/new/find?q=rent';
  await studio.getByRole('button', { name: 'Sign up free' }).click();
  await expect.element(studio.getByRole('button', { name: 'Open again' })).toBeEnabled();
  await popup.reply();
  await expect.element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name })).toBeVisible();
  expect(requests.map((r) => [r.path, r.headers.authorization])).toEqual([
    ['/v1/discover/batch', undefined],
    ['/v1/auth/app-keys', undefined],
    ['/v1/discover/batch', `Bearer ${OD_KEY}`],
  ]);
});
