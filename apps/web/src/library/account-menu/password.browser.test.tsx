/** Exercises password field refusals, session replacement and account request recovery. */
import { expect, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

/** Opens the password dialog through the account menu. */
async function openPassword() {
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Change password', exact: true }).click();
  return { studio, dialog: studio.getByRole('dialog', { name: 'Change password', exact: true }) };
}

test('password refusals keep typed values, success closes with a notice and the next token write refreshes CSRF', async () => {
  const server = await accountsServer();
  const { studio, dialog } = await openPassword();
  const current = dialog.getByRole('textbox', { name: 'Current password', exact: true });
  const next = dialog.getByRole('textbox', { name: 'New password', exact: true });
  const change = dialog.getByRole('button', { name: 'Change password', exact: true });
  await expect.element(current).toHaveFocus();
  await expect.element(next).toHaveAccessibleDescription('At least 12 characters.');
  await current.fill('wrong password');
  await next.fill('a replacement password');
  await change.click();
  await expect.element(current).toHaveAccessibleDescription("That isn't your current password.");
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent("That isn't your current password.");
  await expect.element(current).toHaveValue('wrong password');
  await current.fill(server.accounts.admin.password);
  await next.fill('12345678901');
  await change.click();
  await expect
    .element(next)
    .toHaveAccessibleDescription(
      'At least 12 characters. Use a password of at least 12 characters.',
    );
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('Use a password of at least 12 characters.');
  await next.fill('a replacement password');
  await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }).getByRole('status'))
    .toHaveTextContent('Password changed. Your other sessions were signed out.');
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Agent tokens', exact: true }).click();
  const tokens = studio.getByRole('dialog', { name: 'Agent tokens', exact: true });
  await tokens.getByRole('textbox', { name: 'Name', exact: true }).fill('After password change');
  await tokens.getByRole('button', { name: 'Create token', exact: true }).click();
  await expect
    .element(tokens.getByRole('textbox', { name: 'Token', exact: true }))
    .toHaveValue(expect.stringMatching(/^os_[A-Za-z0-9_-]{43}$/));
  await expect(server.signIn('ada@example.org')).rejects.toThrow();
});

test('current password surrounding spaces are sent as typed', async () => {
  const server = await accountsServer();
  const { dialog } = await openPassword();
  const current = dialog.getByRole('textbox', { name: 'Current password', exact: true });
  await current.fill(` ${server.accounts.admin.password} `);
  await dialog
    .getByRole('textbox', { name: 'New password', exact: true })
    .fill('a replacement password');
  await dialog.getByRole('button', { name: 'Change password', exact: true }).click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent("That isn't your current password.");
  await expect.element(current).toHaveValue(` ${server.accounts.admin.password} `);
});

test('password rate limiting shows the server message', async () => {
  const server = await accountsServer();
  const { dialog } = await openPassword();
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await server.request('/me/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current: 'wrong password', next: 'a replacement password' }),
    });
    expect([response.status, await response.json()]).toEqual([
      400,
      {
        error: {
          code: 'invalid_input',
          message: "That isn't your current password.",
          requestId: expect.any(String),
          issues: [{ path: 'current', message: "That isn't your current password." }],
        },
      },
    ]);
  }
  await dialog
    .getByRole('textbox', { name: 'Current password', exact: true })
    .fill('wrong password');
  await dialog
    .getByRole('textbox', { name: 'New password', exact: true })
    .fill('a replacement password');
  await dialog.getByRole('button', { name: 'Change password', exact: true }).click();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('Too many attempts. Wait a few minutes and try again.');
});

test('Cancel discards the password form without changing the password', async () => {
  const server = await accountsServer();
  const { studio, dialog } = await openPassword();
  await dialog
    .getByRole('textbox', { name: 'Current password', exact: true })
    .fill(server.accounts.admin.password);
  await dialog
    .getByRole('textbox', { name: 'New password', exact: true })
    .fill('a replacement password');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Change password', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Current password', exact: true }))
    .toHaveValue('');
  await expect
    .element(studio.getByRole('textbox', { name: 'New password', exact: true }))
    .toHaveValue('');
  const signedIn = await server.signIn('ada@example.org');
  expect(signedIn.mode).toBe('accounts');
});
