/** Exercises one-time token secrets, expiration, validation and revocation against accounts servers. */
import { expect, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

/** Opens the tokens dialog through the real account menu. */
async function openTokens() {
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Agent tokens', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Agent tokens', exact: true });
  await expect.element(dialog.getByText('No agent tokens yet.', { exact: true })).toBeVisible();
  return { studio, dialog };
}

test('Never creates a one-time token, copies it and forgets its secret after Done', async () => {
  const server = await accountsServer();
  const { studio, dialog } = await openTokens();
  await expect.element(dialog.getByRole('textbox', { name: 'Name', exact: true })).toHaveFocus();
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Claude on my laptop');
  await expect.element(dialog.getByRole('radio', { name: 'Never', exact: true })).toBeChecked();
  await dialog.getByRole('button', { name: 'Create token', exact: true }).click();
  const field = dialog.getByRole('textbox', { name: 'Token', exact: true });
  await expect.element(field).toHaveValue(expect.stringMatching(/^os_[A-Za-z0-9_-]{43}$/));
  const input = field.element();
  if (!(input instanceof HTMLInputElement)) throw new Error('Expected a token input.');
  const token = input.value;
  await expect.element(field).toHaveAttribute('readonly');
  const command = dialog.getByRole('region', { name: 'Connect Claude Code', exact: true });
  await expect.element(command).toBeVisible();
  expect(command.element().textContent).toBe(
    `claude mcp add --transport http openstudio ${location.origin}/mcp --header "Authorization: Bearer ${token}"`,
  );
  await expect
    .element(dialog.getByText('This is the only time the token is shown.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Copy token', exact: true }).click();
  await expect
    .element(dialog.getByRole('button', { name: 'Copied token', exact: true }))
    .toBeVisible();
  expect(await navigator.clipboard.readText()).toBe(token);
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect
    .element(dialog.getByRole('textbox', { name: 'Token', exact: true }))
    .not.toBeInTheDocument();
  expect(
    dialog
      .getByRole('list', { name: 'Agent tokens', exact: true })
      .getByRole('listitem')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['Claude on my laptopCreated just nowNever usedNo expiryRevoke']);
  expect(document.body.textContent).not.toContain(token);
  expect(
    studio
      .getByRole('textbox')
      .elements()
      .map((input) => input.getAttribute('value')),
  ).not.toContain(token);
  const response = await server.request('/me/tokens');
  expect([response.status, await response.json()]).toEqual([
    200,
    [
      {
        id: expect.any(String),
        name: 'Claude on my laptop',
        createdAt: expect.any(Number),
        lastUsedAt: null,
        expiresAt: null,
      },
    ],
  ]);
});

test.each([30, 90])('%i days persists its expiration and shows the calendar date', async (days) => {
  const server = await accountsServer();
  const { dialog } = await openTokens();
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Expiring token');
  await dialog
    .getByRole('radiogroup', { name: 'Expires', exact: true })
    .getByText(`${days} days`, { exact: true })
    .click();
  await expect
    .element(dialog.getByRole('radio', { name: `${days} days`, exact: true }))
    .toBeChecked();
  const before = Date.now();
  await dialog.getByRole('button', { name: 'Create token', exact: true }).click();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  const response = await server.request('/me/tokens');
  const listed = await response.json();
  const expected = before + days * 86_400_000;
  expect([response.status, listed]).toEqual([
    200,
    [
      {
        id: expect.any(String),
        name: 'Expiring token',
        createdAt: expect.any(Number),
        lastUsedAt: null,
        expiresAt: expect.any(Number),
      },
    ],
  ]);
  expect(Math.abs(listed[0].expiresAt - expected)).toBeLessThan(60_000);
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(
    listed[0].expiresAt,
  );
  expect(
    dialog
      .getByRole('listitem')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([`Expiring tokenCreated just nowNever usedExpires ${date}Revoke`]);
});

test.each(['', 'x'.repeat(61), '   '])(
  'invalid token name %j shows the server refusal under Name without creating a token',
  async (value) => {
    const server = await accountsServer();
    const { dialog } = await openTokens();
    const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
    await name.fill(value);
    await dialog.getByRole('button', { name: 'Create token', exact: true }).click();
    const message = 'Name the token with 1 to 60 characters, such as "Claude on my laptop".';
    await expect.element(dialog.getByRole('alert')).toHaveTextContent(message);
    await expect.element(name).toHaveAccessibleDescription(message);
    await expect.element(name).toHaveValue(value);
    expect(await (await server.request('/me/tokens')).json()).toEqual([]);
  },
);

test('Revoke removes the token from the list and the server', async () => {
  const server = await accountsServer();
  const { dialog } = await openTokens();
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Claude');
  await dialog.getByRole('button', { name: 'Create token', exact: true }).click();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await dialog.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect.element(dialog.getByText('No agent tokens yet.', { exact: true })).toBeVisible();
  await expect
    .element(dialog.getByRole('list', { name: 'Agent tokens', exact: true }))
    .not.toBeInTheDocument();
  expect(await (await server.request('/me/tokens')).json()).toEqual([]);
});

test('a token revoked elsewhere shows the server refusal and refreshes the stale list', async () => {
  const server = await accountsServer();
  const { dialog } = await openTokens();
  await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Claude');
  await dialog.getByRole('button', { name: 'Create token', exact: true }).click();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  const [token] = await (await server.request('/me/tokens')).json();
  const removed = await server.request(`/me/tokens/${token.id}`, { method: 'DELETE' });
  expect(removed.status).toBe(204);
  await dialog.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect.element(dialog.getByRole('alert')).toHaveTextContent('Resource not found.');
  await expect.element(dialog.getByText('No agent tokens yet.', { exact: true })).toBeVisible();
  await expect
    .element(dialog.getByRole('list', { name: 'Agent tokens', exact: true }))
    .not.toBeInTheDocument();
  expect(await (await server.request('/me/tokens')).json()).toEqual([]);
});

test('correcting a refused token name clears the error and Enter creates the token', async () => {
  await accountsServer();
  const { studio, dialog } = await openTokens();
  const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('   ');
  await studio.userEvent.keyboard('{Enter}');
  const error = dialog.getByRole('alert');
  await expect
    .element(error)
    .toHaveTextContent('Name the token with 1 to 60 characters, such as "Claude on my laptop".');
  await name.fill('Studio');
  await expect.element(error).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(dialog.getByRole('textbox', { name: 'Token', exact: true }))
    .toHaveValue(expect.stringMatching(/^os_[A-Za-z0-9_-]{43}$/));
});
