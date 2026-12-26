/** Exercises account menu access, destinations and profile loading in the real library. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import { answerWith, holdStudioRequest } from '../../test/network/studio-server';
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
  ).toEqual([
    'Agent tokens',
    'Change password',
    'Members',
    'Published',
    'Sign-in',
    'Assistant',
    'System',
    'Sign out',
  ]);
  expect(
    menu
      .getByRole('group', { name: 'Admin', exact: true })
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Members', 'Published', 'Sign-in', 'Assistant', 'System']);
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

test('the browser library offers quick switching and no account menu', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const banner = studio.getByRole('banner');
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(
    banner
      .getByRole('button')
      .elements()
      .map((item) => item.textContent),
  ).toEqual([`Find a chart or project${navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K'}`]);
  expect(
    banner
      .getByRole('link')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['OpenStudio', 'New chart']);
});

test('the account trigger stays hidden while me loads and logs its signed-out failure', async () => {
  const server = await accountsServer();
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const logged = vi.spyOn(console, 'error');
  onTestFinished(() => {
    held.resolve();
    logged.mockRestore();
  });
  network.use(holdStudioRequest('/me', held.promise, { onHeld: () => requested.resolve() }));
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
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(logged.mock.calls.filter(([message]) => message === 'Could not sign out.')).toEqual([
    ['Could not sign out.', expect.any(TypeError)],
  ]);
});

const PASSWORDS_OFF = (me: Record<string, unknown>) => ({ ...me, passwords: false });

/** Reads the account menu's item names after opening it from the trigger named `trigger`. */
async function accountItems(studio: Awaited<ReturnType<typeof renderStudio>>, trigger: string) {
  await studio.getByRole('button', { name: trigger, exact: true }).click();
  const menu = studio.getByRole('menu', { name: 'Account', exact: true });
  await expect.element(menu.getByRole('menuitem', { name: 'Agent tokens' })).toBeVisible();
  return menu
    .getByRole('menuitem')
    .elements()
    .map((item) => item.textContent);
}

test('an admin has no Change password item when the server turned passwords off', async () => {
  await accountsServer();
  network.use(answerWith('/me', PASSWORDS_OFF));
  const studio = await renderStudio({ hash: '#/' });
  expect(await accountItems(studio, 'Ada')).toEqual([
    'Agent tokens',
    'Members',
    'Published',
    'Sign-in',
    'Assistant',
    'System',
    'Sign out',
  ]);
});

test('a member has no Change password item when the server turned passwords off', async () => {
  await accountsServer({ as: 'member' });
  network.use(answerWith('/me', PASSWORDS_OFF));
  const studio = await renderStudio({ hash: '#/' });
  expect(await accountItems(studio, 'Bea')).toEqual(['Agent tokens', 'Sign out']);
});

test('a member who joined without a password has no Change password item', async () => {
  await accountsServer({ as: 'member' });
  network.use(answerWith('/me', (me) => ({ ...me, hasPassword: false })));
  const studio = await renderStudio({ hash: '#/' });
  expect(await accountItems(studio, 'Bea')).toEqual(['Agent tokens', 'Sign out']);
});

test('a server that does not report passwords still offers Change password', async () => {
  await accountsServer({ as: 'member' });
  network.use(answerWith('/me', ({ passwords: _on, hasPassword: _set, ...me }) => me));
  const studio = await renderStudio({ hash: '#/' });
  expect(await accountItems(studio, 'Bea')).toEqual([
    'Agent tokens',
    'Change password',
    'Sign out',
  ]);
});

test('a profile whose passwords is not a boolean is unreadable and shows no account menu', async () => {
  await accountsServer();
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => logged.mockRestore());
  network.use(answerWith('/me', (me) => ({ ...me, passwords: 'no' })));
  const studio = await renderStudio({ hash: '#/' });
  await expect
    .poll(() =>
      logged.mock.calls.filter(([message]) => message === 'Could not load the account menu.'),
    )
    .toEqual([
      [
        'Could not load the account menu.',
        expect.objectContaining({
          name: 'StoreUnavailableError',
          message: 'OpenStudio could not complete the request. Try again, or reload the page.',
        }),
      ],
    ]);
  await expect
    .element(studio.getByRole('button', { name: 'Ada', exact: true }))
    .not.toBeInTheDocument();
});
