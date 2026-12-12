/** Exercises account menu access, destinations and profile loading in the real library. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

test('Ada opens the account header and ordered actions with an Admin group', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  const menu = studio.getByRole('menu', { name: 'Account', exact: true });
  await expect.element(studio.getByText(/^Adaada@example\.orgAdmin of Metro Desk/)).toBeVisible();
  expect(
    menu
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Agent tokens', 'Change password', 'Members', 'Assistant', 'System', 'Sign out']);
  expect(
    menu
      .getByRole('group', { name: 'Admin', exact: true })
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Members', 'Assistant', 'System']);
  await studio.userEvent.keyboard('{Home}');
  await expect
    .element(menu.getByRole('menuitem', { name: 'Agent tokens', exact: true }))
    .toHaveFocus();
});

test('Bea opens only member actions without an Admin group', async () => {
  await accountsServer({ as: 'member' });
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Bea', exact: true }).click();
  const menu = studio.getByRole('menu', { name: 'Account', exact: true });
  await expect.element(studio.getByText(/^Beabea@example\.orgMember of Metro Desk/)).toBeVisible();
  expect(
    menu
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Agent tokens', 'Change password', 'Sign out']);
  await expect
    .element(menu.getByRole('group', { name: 'Admin', exact: true }))
    .not.toBeInTheDocument();
});

test('Members navigates to the admin members route', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Members', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/admin/members');
});

test('the browser library keeps exactly its existing top bar actions', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const banner = studio.getByRole('banner');
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  expect(
    banner
      .getByRole('button')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([]);
  expect(
    banner
      .getByRole('link')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['OpenStudio', 'New chart']);
});

test('the account trigger stays hidden while me loads and logs its signed-out failure', async () => {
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
    if (String(input).endsWith('/_studio/v1/me')) {
      requested.resolve();
      await held.promise;
    }
    return send(input, init);
  };
  const studio = await renderStudio({ hash: '#/' });
  await requested.promise;
  await expect
    .element(studio.getByRole('button', { name: 'Ada', exact: true }))
    .not.toBeInTheDocument();
  await server.signOut(server.accounts.admin.email);
  held.resolve();
  await expect
    .poll(() =>
      logged.mock.calls.filter(([message]) => message === 'Could not load the account menu.'),
    )
    .toEqual([
      [
        'Could not load the account menu.',
        expect.objectContaining({
          name: 'SignedOutError',
          message: 'Signed out. Sign in again to save.',
        }),
      ],
    ]);
  await expect
    .element(studio.getByRole('button', { name: 'Ada', exact: true }))
    .not.toBeInTheDocument();
});

test('Agent tokens reports a session that ended after the menu loaded', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('menuitem', { name: 'Agent tokens', exact: true }).click();
  await expect
    .element(studio.getByRole('dialog', { name: 'Agent tokens', exact: true }).getByRole('alert'))
    .toHaveTextContent('Signed out. Sign in again to save.');
});

test('System navigates to the admin system route', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'System', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/admin/system');
});

test('a sign-out that cannot reach the server stays in the library and asks to try again', async () => {
  const server = await accountsServer();
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await server.stop();
  await studio.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('alert'))
    .toHaveTextContent('Could not sign out. Try again.');
  expect(notice.getByRole('alert').element().textContent).toBe('Could not sign out. Try again.');
  expect(location.hash).toBe('#/');
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  expect(logged.mock.calls.filter(([message]) => message === 'Could not sign out.')).toEqual([
    ['Could not sign out.', expect.any(TypeError)],
  ]);
});
