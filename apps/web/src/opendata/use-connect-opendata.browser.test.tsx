/** The hook's public connection metadata, over the real app and key vault. */
import { expect, onTestFinished, test } from 'vitest';
import { App } from '../app/App';
import { forgetOpenDataKey, keepOpenDataKey } from '../assistant/keys/vault';
import { OD_KEY } from '../test/find-data';
import { renderStudio } from '../test/studio';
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
    <>
      <App />
      <ConnectionMetadata />
    </>,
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

test('a same-tab exchange keeps its key after leaving discovery and does not restart its search', async () => {
  const { getOpenDataKey } = await import('../assistant/keys/vault');
  const { savedOpenDataReturn, connectedResponse } = await import('../test/opendata-connect');
  const { stubOpenData } = await import('../test/opendata');
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  savedOpenDataReturn();
  const answer = Promise.withResolvers<Response>();
  const network = stubOpenData({ '/v1/auth/app-keys': () => answer.promise });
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
  await expect.poll(getOpenDataKey).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
    email: 'author@example.com',
  });
  expect(network.requests.map(({ path }) => path)).toEqual(['/v1/auth/app-keys']);
  expect(Object.fromEntries(Object.entries(sessionStorage))).toEqual({});
});
