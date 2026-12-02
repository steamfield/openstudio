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
