/** Exercises pending and signed-out System requests at the HTTP boundary. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

/** Holds a real System response until the test releases it. */
function holdSystemAnswer(released: Promise<void>) {
  const send = globalThis.fetch;
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const response = await send(input, init);
    if (String(input).endsWith('/_studio/v1/admin/system')) await released;
    return response;
  };
}

test('status loading is announced until the real response is released', async () => {
  await accountsServer();
  const held = Promise.withResolvers<void>();
  onTestFinished(() => held.resolve());
  holdSystemAnswer(held.promise);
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
