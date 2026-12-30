/** Covers stale members, changed access and unexpected action failures using the real server. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import type { MemberSummary } from '../accounts/api';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';

/** Reads the real member list for independent admin mutations. */
async function members(
  server: Awaited<ReturnType<typeof accountsServer>>,
): Promise<MemberSummary[]> {
  const response = await server.request('/admin/members');
  expect(response.status).toBe(200);
  return response.json();
}

/** Makes a real role update outside the rendered page. */
async function changeRole(
  server: Awaited<ReturnType<typeof accountsServer>>,
  id: string,
  role: string,
) {
  const response = await server.request(`/admin/members/${id}/role`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  expect(response.status).toBe(200);
}

test('a signed-out invite action preserves the form and shows the exact refusal in the dialog', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  await expect.element(studio.getByRole('table', { name: 'Members', exact: true })).toBeVisible();
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('button', { name: 'Create invite link', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Create invite link', exact: true });
  await dialog.getByRole('textbox', { name: 'Email', exact: true }).fill('sam@example.org');
  await dialog.getByRole('button', { name: 'Create link', exact: true }).click();
  await expect
    .poll(() => dialog.getByRole('alert').element().textContent)
    .toBe('Signed out. Sign in again to save.');
  await expect
    .element(dialog.getByRole('textbox', { name: 'Email', exact: true }))
    .toHaveValue('sam@example.org');
});

test.each(['role', 'reset', 'remove'])(
  'a missing member during %s shows the refusal and refreshes the member list',
  async (action) => {
    const server = await accountsServer();
    const studio = await renderStudio({ hash: '#/admin/members' });
    await studio.getByRole('button', { name: 'More for Bea' }).click();
    if (action !== 'role')
      await studio
        .getByRole('menuitem', {
          name: action === 'reset' ? 'Create reset link' : 'Remove Bea',
          exact: true,
        })
        .click();
    const bea = (await members(server)).find((member) => member.name === 'Bea');
    if (!bea) throw new Error('Bea is missing from the fixture.');
    expect((await server.request(`/admin/members/${bea.id}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    if (action === 'role')
      await studio.getByRole('menuitem', { name: 'Make admin', exact: true }).click();
    else
      await studio
        .getByRole('dialog')
        .getByRole('button', {
          name: action === 'reset' ? 'Create reset link' : 'Remove member',
          exact: true,
        })
        .click();
    const surface = action === 'role' ? studio.getByRole('main') : studio.getByRole('dialog');
    await expect
      .poll(() => surface.getByRole('alert').element().textContent)
      .toBe('That member is no longer on this server.');
    if (action !== 'role')
      await studio.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect
      .poll(() =>
        studio
          .getByRole('table', { name: 'Members', exact: true })
          .getByRole('row')
          .elements()
          .slice(1)
          .map((row) =>
            page
              .elementLocator(row)
              .getByRole('cell')
              .elements()
              .map((cell) => cell.textContent),
          ),
      )
      .toEqual([['Ada (you)', 'ada@example.org', 'Admin', 'Now', '']]);
    await expect
      .element(studio.getByText("1 member. Admins see this page; members don't.", { exact: true }))
      .toBeVisible();
  },
);

test.each(['role', 'reset', 'remove', 'invite', 'revoke'])(
  'a forbidden %s after demotion shows its message and removes the table',
  async (action) => {
    const server = await accountsServer();
    const studio = await renderStudio({ hash: '#/admin/members' });
    await expect.element(studio.getByRole('table', { name: 'Members', exact: true })).toBeVisible();
    if (action === 'revoke') {
      expect(
        (
          await server.request('/admin/invites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'sam@example.org', role: 'member' }),
          })
        ).status,
      ).toBe(201);
      location.hash = '#/';
      await expect
        .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
        .toBeVisible();
      location.hash = '#/admin/members';
      await expect.element(studio.getByRole('button', { name: 'Revoke invite' })).toBeVisible();
    } else if (action === 'invite') {
      await studio.getByRole('button', { name: 'Create invite link', exact: true }).click();
      await studio.getByRole('textbox', { name: 'Email', exact: true }).fill('sam@example.org');
    } else {
      await studio.getByRole('button', { name: 'More for Bea' }).click();
      if (action !== 'role')
        await studio
          .getByRole('menuitem', {
            name: action === 'reset' ? 'Create reset link' : 'Remove Bea',
            exact: true,
          })
          .click();
    }
    const list = await members(server);
    const ada = list.find((member) => member.name === 'Ada');
    const bea = list.find((member) => member.name === 'Bea');
    if (!ada || !bea) throw new Error('The fixture members are missing.');
    await changeRole(server, bea.id, 'admin');
    await changeRole(server, ada.id, 'member');
    if (action === 'role')
      await studio.getByRole('menuitem', { name: 'Make admin', exact: true }).click();
    else if (action === 'revoke')
      await studio.getByRole('button', { name: 'Revoke invite', exact: true }).click();
    else
      await studio
        .getByRole('dialog')
        .getByRole('button', {
          name:
            action === 'invite'
              ? 'Create link'
              : action === 'reset'
                ? 'Create reset link'
                : 'Remove member',
          exact: true,
        })
        .click();
    const inDialog = action !== 'role' && action !== 'revoke';
    await expect
      .poll(
        () =>
          (inDialog ? studio.getByRole('dialog') : studio.getByRole('main'))
            .getByRole('alert')
            .element().textContent,
      )
      .toBe('Your role does not allow this.');
    if (inDialog)
      await studio.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect
      .element(studio.getByRole('main').getByRole('alert'))
      .toHaveTextContent('Your role does not allow this.');
    await expect
      .element(studio.getByRole('table', { name: 'Members', exact: true }))
      .not.toBeInTheDocument();
  },
);

test('an unexpected transport failure shows the fixed request message and logs the original error', async () => {
  const server = await accountsServer();
  // Admin reads the server's status on every tab. Let that finish, so only the action can fail.
  const studio = await renderStudio({ hash: '#/admin/system' });
  await expect.element(studio.getByRole('heading', { name: 'Version', exact: true })).toBeVisible();
  await studio.getByRole('tab', { name: 'Members', exact: true }).click();
  await studio.getByRole('button', { name: 'More for Bea' }).click();
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  onTestFinished(() => log.mockRestore());
  await commands.localStop(server.key);
  await studio.getByRole('menuitem', { name: 'Make admin', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('OpenStudio could not complete the request. Try again, or reload the page.');
  expect(log.mock.calls).toEqual([['Admin request failed.', expect.any(Error)]]);
});

test('multiword names use the first word in actions and cancelling leaves the member untouched', async () => {
  const server = await accountsServer();
  await server.addMember({ name: 'Eve Stone', email: 'eve@example.org', role: 'member' });
  const studio = await renderStudio({ hash: '#/admin/members' });
  for (const [item, title] of [
    ['Create reset link', 'Create a reset link for Eve?'],
    ['Remove Eve', 'Remove Eve Stone?'],
  ]) {
    await studio.getByRole('button', { name: 'More for Eve Stone', exact: true }).click();
    await studio.getByRole('menuitem', { name: item, exact: true }).click();
    const dialog = studio.getByRole('dialog', { name: title, exact: true });
    await expect.element(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  }
  await expect
    .poll(() =>
      studio
        .getByRole('table', { name: 'Members', exact: true })
        .getByRole('row')
        .elements()
        .slice(1)
        .map((row) =>
          page
            .elementLocator(row)
            .getByRole('cell')
            .elements()
            .map((cell) => cell.textContent),
        ),
    )
    .toEqual([
      ['Ada (you)', 'ada@example.org', 'Admin', 'Now', ''],
      ['Bea', 'bea@example.org', 'Member', 'Never', ''],
      ['Eve Stone', 'eve@example.org', 'Member', 'Never', ''],
    ]);
});
