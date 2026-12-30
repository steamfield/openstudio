/** Exercises snapshot refreshes without replacing the server's responses. */
import { http } from 'msw';
import { expect, onTestFinished, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import { forwardToServer, STUDIO_V1 } from '../../test/network/studio-server';
import { renderStudio } from '../../test/studio';

const workingLabel = 'Backing up. Saves wait until the copy is done, about a minute.';

test('backup stays working until status answers, then updates the snapshot and disk banner together', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } });
  const held = Promise.withResolvers<void>();
  const refreshing = Promise.withResolvers<void>();
  let backedUp = false;
  onTestFinished(() => held.resolve());
  network.use(
    http.get(`${STUDIO_V1}/admin/system`, async ({ request }) => {
      const response = await forwardToServer(request);
      if (backedUp) {
        refreshing.resolve();
        await held.promise;
      }
      return response;
    }),
    http.post(`${STUDIO_V1}/backups`, async ({ request }) => {
      const response = await forwardToServer(request);
      if (response.ok) backedUp = true;
      return response;
    }),
  );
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
  const signedOut = Promise.withResolvers<void>();
  network.use(
    http.post(`${STUDIO_V1}/backups`, async ({ request }) => {
      const response = await forwardToServer(request);
      const ending =
        response.status === 201
          ? server.signOut(server.accounts.admin.email)
          : Promise.reject(new Error(`The backup answered ${response.status}, not 201.`));
      await ending.then(signedOut.resolve, signedOut.reject);
      return response;
    }),
  );
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect.element(studio.getByText('No backups yet.', { exact: true })).toBeVisible();
  const backups = studio.getByRole('region', { name: 'Backups', exact: true });
  const button = backups.getByRole('button', { name: 'Back up now', exact: true });
  await button.click();
  // The snapshot and the sign-out are server work and a Node command, both routed through the
  // shard's shared Vitest process; on a loaded CI host they alone can use the 5 s poll. Wait for
  // them as the first test waits for its held refresh, so the poll times only the refused refresh.
  await signedOut.promise;
  await expect
    .poll(() => backups.getByRole('alert').element().textContent)
    .toBe('Backup saved. Sign in again to refresh this page.');
  await expect.element(button).toBeEnabled();
  expect(
    studio
      .getByRole('tabpanel', { name: 'System', exact: true })
      .getByRole('heading')
      .elements()
      .map((heading) => heading.textContent),
  ).toEqual(['Version', 'Address', 'Storage', 'Publishing', 'Backups', 'Health']);
  expect(
    studio
      .getByRole('alert')
      .elements()
      .map((alert) => alert.textContent),
  ).toEqual(['Backup saved. Sign in again to refresh this page.']);
  await expect
    .element(backups.getByText('No backups yet.', { exact: true }))
    .not.toBeInTheDocument();
  await server.signIn(server.accounts.admin.email);
  const status = await (await server.request('/admin/system')).json();
  expect(status.backups.last).toEqual(
    expect.objectContaining({ createdAt: expect.any(Number), name: expect.any(String) }),
  );
  const { createdAt, bytes } = status.backups.last;
  const time = new Date(createdAt).toTimeString().slice(0, 5);
  const size =
    bytes < 999500 ? `${Math.round(bytes / 1000)} KB` : `${Math.round(bytes / 1000000)} MB`;
  await expect
    .element(backups.getByText(`Last backup today at ${time}, ${size}`, { exact: true }))
    .toBeVisible();
});
