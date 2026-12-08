/** Exercises snapshot refreshes without replacing the server's responses. */
import { expect, onTestFinished, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

const workingLabel = 'Backing up. Saves wait until the copy is done, about a minute.';

test('backup stays working until status answers, then updates the snapshot and disk banner together', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } });
  const send = globalThis.fetch;
  const held = Promise.withResolvers<void>();
  const refreshing = Promise.withResolvers<void>();
  let backedUp = false;
  onTestFinished(() => {
    held.resolve();
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const response = await send(input, init);
    if (backedUp && String(input).endsWith('/admin/system')) {
      refreshing.resolve();
      await held.promise;
    }
    if (String(input).endsWith('/backups') && init?.method === 'POST' && response.ok)
      backedUp = true;
    return response;
  };
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  const banner = studio.getByText("The data folder's disk is 95% full", { exact: true });
  await expect.element(banner).toBeVisible();
  await server.restart({ env: { OPENSTUDIO_TEST_DISK_USED: '0.89' } });
  const button = studio.getByRole('button', { name: 'Back up now', exact: true });
  await button.click();
  await refreshing.promise;
  const working = studio.getByRole('status', { name: workingLabel, exact: true });
  await expect.element(working).toBeVisible();
  await expect.element(button).toBeDisabled();
  held.resolve();
  await expect.element(working).not.toBeInTheDocument();
  // Read at the moment the working sentence disappears so an empty intermediate line fails.
  expect(
    studio.getByRole('region', { name: 'Backups', exact: true }).element().textContent,
  ).toMatch(/Back up nowLast backup today at \d{2}:\d{2}, \d+(?:\.\d)? (?:bytes|KB|MB|GB|TB)/);
  await expect.element(button).toBeEnabled();
  await expect.element(banner).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('meter', { name: 'Disk used', exact: true }))
    .toHaveAttribute('aria-valuenow', '89');
});

test('a signed-out refresh after a successful backup keeps sections and shows one notice under the controls', async () => {
  const server = await accountsServer();
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const response = await send(input, init);
    if (String(input).endsWith('/backups') && init?.method === 'POST') {
      expect(response.status).toBe(201);
      await server.signOut(server.accounts.admin.email);
    }
    return response;
  };
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  const backups = studio.getByRole('region', { name: 'Backups', exact: true });
  const button = backups.getByRole('button', { name: 'Back up now', exact: true });
  await button.click();
  await expect
    .poll(() => backups.getByRole('alert').element().textContent)
    .toBe('Signed out. Sign in again to save.');
  await expect.element(button).toBeEnabled();
  expect(
    studio
      .getByRole('tabpanel', { name: 'System', exact: true })
      .getByRole('heading')
      .elements()
      .map((heading) => heading.textContent),
  ).toEqual(['Version', 'Address', 'Storage', 'Backups', 'Health']);
  expect(
    studio
      .getByRole('alert')
      .elements()
      .map((alert) => alert.textContent),
  ).toEqual(['Signed out. Sign in again to save.']);
  await expect.element(backups.getByText('No backups yet.', { exact: true })).toBeVisible();
  await server.signIn(server.accounts.admin.email);
  const status = await (await server.request('/admin/system')).json();
  expect(status.backups.last).toEqual(
    expect.objectContaining({ createdAt: expect.any(Number), name: expect.any(String) }),
  );
});
