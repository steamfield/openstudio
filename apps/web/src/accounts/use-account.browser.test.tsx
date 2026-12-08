/** Exercises account loading and reload through the real store provider. */
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { StoreProvider } from '../app/StoreProvider';
import { accountsServer } from '../test/local-server';
import { Button } from '../ui';
import { useAccount, useAccountsApi } from './use-account';

/** Displays the hook's public state and reload action. */
function AccountProbe() {
  const api = useAccountsApi();
  const account = useAccount();
  return (
    <>
      <output aria-label="Accounts client">{api ? 'server' : 'unavailable'}</output>
      <output aria-label="Account">
        {account.status === 'ready'
          ? JSON.stringify(account.me)
          : account.status === 'failed'
            ? account.error.message
            : account.status}
      </output>
      {account.status === 'ready' && <Button onPress={account.reload}>Reload account</Button>}
    </>
  );
}

test('account reload replaces a ready profile and reports a session that ended', async () => {
  const server = await accountsServer();
  onTestFinished(cleanup);
  const view = await render(
    <StoreProvider>
      <AccountProbe />
    </StoreProvider>,
  );
  const output = view.getByRole('status', { name: 'Account', exact: true });
  const profile = await server.request('/me').then((response) => response.json());
  await expect
    .element(view.getByRole('status', { name: 'Accounts client' }))
    .toHaveTextContent('server');
  await expect.element(output).toHaveTextContent(JSON.stringify(profile));
  const updated = await server.request('/me', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ada Lovelace' }),
  });
  expect([updated.status, await updated.json()]).toEqual([
    200,
    { ...profile, name: 'Ada Lovelace' },
  ]);
  await view.getByRole('button', { name: 'Reload account' }).click();
  await expect
    .element(output)
    .toHaveTextContent(JSON.stringify({ ...profile, name: 'Ada Lovelace' }));
  await server.signOut(server.accounts.admin.email);
  await view.getByRole('button', { name: 'Reload account' }).click();
  await expect.element(output).toHaveTextContent('Signed out. Sign in again to save.');
  await expect
    .element(view.getByRole('button', { name: 'Reload account' }))
    .not.toBeInTheDocument();
});
