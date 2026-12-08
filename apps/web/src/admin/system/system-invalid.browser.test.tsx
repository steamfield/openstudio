/** Exercises unreadable System responses and missing disk facts at the HTTP boundary. */
import { expect, onTestFinished, test, vi } from 'vitest';
import type { SystemStatus } from '../../accounts/api';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

/** Corrupts only the selected real HTTP response, retaining the real accounts client. */
function systemAnswer(change: (response: Response) => Promise<Response>) {
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const response = await send(input, init);
    return String(input).endsWith('/_studio/v1/admin/system') ? change(response) : response;
  };
}

test.each(['missing', 'zero'])('a %s disk is Unknown without a meter or banner', async (kind) => {
  await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } });
  systemAnswer(async (response) => {
    const value: SystemStatus = await response.json();
    value.storage.disk = kind === 'missing' ? null : { totalBytes: 0, freeBytes: 0 };
    return Response.json(value);
  });
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .poll(
      () =>
        studio
          .getByRole('table', { name: 'Health', exact: true })
          .getByRole('row', { name: 'Disk Unknown', exact: true })
          .element().textContent,
    )
    .toBe('DiskUnknown');
  await expect
    .element(studio.getByText("Disk space can't be read on this system.", { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('meter', { name: 'Disk used', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText(/^The data folder's disk is /)).not.toBeInTheDocument();
});

test('the banner follows warning even when the reported percentage is below 90', async () => {
  await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } });
  systemAnswer(async (response) => {
    const value: SystemStatus = await response.json();
    value.storage.disk = { totalBytes: 1000000, freeBytes: 500000 };
    return Response.json(value);
  });
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .element(studio.getByText("The data folder's disk is 50% full", { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('meter', { name: 'Disk used', exact: true }))
    .toHaveAttribute('aria-valuenow', '50');
});

test('unreadable status shows the fixed failure, omits sections and logs unexpected causes', async () => {
  await accountsServer();
  const logged = vi.spyOn(console, 'error');
  onTestFinished(() => logged.mockRestore());
  systemAnswer(async () => new Response('not JSON', { status: 200 }));
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .poll(
      () =>
        studio.getByRole('tabpanel', { name: 'System', exact: true }).getByRole('alert').element()
          .textContent,
    )
    .toBe('OpenStudio could not complete the request. Try again, or reload the page.');
  await expect
    .poll(() => logged.mock.calls.filter(([message]) => message === 'Admin request failed.'))
    .toEqual([
      ['Admin request failed.', expect.objectContaining({ name: 'StoreUnavailableError' })],
      ['Admin request failed.', expect.objectContaining({ name: 'StoreUnavailableError' })],
    ]);
  await expect
    .element(studio.getByRole('heading', { name: 'Version', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText(/^The data folder's disk is /)).not.toBeInTheDocument();
});

test('status loading is announced until the real response is released', async () => {
  await accountsServer();
  const held = Promise.withResolvers<void>();
  onTestFinished(() => held.resolve());
  systemAnswer(async (response) => {
    await held.promise;
    return response;
  });
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .poll(() =>
      studio
        .getByRole('status')
        .elements()
        .map((element) => element.textContent),
    )
    .toEqual(["Reading the server's status"]);
  await expect
    .element(studio.getByRole('status', { name: "Reading the server's status", exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('heading', { name: 'Version', exact: true }))
    .not.toBeInTheDocument();
  held.resolve();
  await expect.element(studio.getByRole('heading', { name: 'Version', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('status', { name: "Reading the server's status", exact: true }))
    .not.toBeInTheDocument();
});

test('a command supplied by the server is shown verbatim, including host quoting', async () => {
  await accountsServer();
  const command = "docker exec studio openstudio backup '/data/a folder'";
  systemAnswer(async (response) => {
    const value: SystemStatus = await response.json();
    value.backups.command = command;
    return Response.json(value);
  });
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect
    .poll(
      () =>
        studio
          .getByRole('region', { name: 'From the command line on the host', exact: true })
          .element().textContent,
    )
    .toBe(command);
});

test('a signed-out status response refuses all sections without logging a disk warning', async () => {
  const server = await accountsServer();
  const send = globalThis.fetch;
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const logged = vi.spyOn(console, 'error');
  onTestFinished(() => {
    held.resolve();
    logged.mockRestore();
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/_studio/v1/admin/system')) {
      requested.resolve();
      await held.promise;
    }
    return send(input, init);
  };
  const studio = await renderStudio({ hash: '#/admin/system' });
  await requested.promise;
  await server.signOut(server.accounts.admin.email);
  held.resolve();
  await expect
    .poll(
      () =>
        studio.getByRole('tabpanel', { name: 'System', exact: true }).getByRole('alert').element()
          .textContent,
    )
    .toBe('Signed out. Sign in again to save.');
  await expect
    .element(studio.getByRole('heading', { name: 'Version', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText(/^The data folder's disk is /)).not.toBeInTheDocument();
  expect(logged.mock.calls.filter(([message]) => message === 'Admin request failed.')).toEqual([]);
});
