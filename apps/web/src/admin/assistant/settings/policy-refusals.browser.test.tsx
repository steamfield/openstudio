/** Exercises policy field refusals and expired sessions without replacing server responses. */
import { expect, test } from 'vitest';
import { accountsServer } from '../../../test/local-server';
import { enableAssistant } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';
import { openRouterModels } from './catalog-fixture';

test('an excessive weekly limit shows the server refusal under the field and clearing it restores no limit', async () => {
  const server = await accountsServer({ provider: true });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const limit = studio.getByRole('textbox', { name: 'Weekly limit per member, US dollars' });
  await limit.fill('1000000.01');
  await studio.userEvent.tab();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Enter a weekly limit between $0 and $1,000,000.');
  await expect.element(limit).toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(limit)
    .toHaveAccessibleDescription(
      'USD a week, the default for every member. Resets Monday 00:00 UTC Enter a weekly limit between $0 and $1,000,000.',
    );
  await expect.element(limit).toHaveValue('1000000.01');
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await limit.fill('');
  await studio.getByText('Assistant on', { exact: true }).click();
  await studio.getByText('Send sample rows', { exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  expect(await server.as(server.accounts.admin.email).request('/admin/assistant')).toEqual({
    status: 200,
    body: {
      enabled: true,
      sendRows: false,
      ownKeys: true,
      defaultModel: null,
      defaultWeeklyLimitUsd: null,
      keys: [],
      models: [],
      limits: [],
    },
  });
});

test('a signed-out save keeps all unsaved policy values and the server sentence', async () => {
  const server = await accountsServer({ provider: true });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await studio.getByText('Assistant on', { exact: true }).click();
  await studio.getByText('Send sample rows', { exact: true }).click();
  await studio.getByText('Members may not use their own key', { exact: true }).click();
  await studio.getByRole('textbox', { name: 'Weekly limit per member, US dollars' }).fill('25');
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Signed out. Sign in again to save.');
  await expect.element(studio.getByRole('switch', { name: 'Assistant on' })).toBeChecked();
  await expect.element(studio.getByRole('switch', { name: 'Send sample rows' })).not.toBeChecked();
  await expect
    .element(studio.getByRole('switch', { name: 'Members may not use their own key' }))
    .toBeChecked();
  await expect
    .element(studio.getByRole('textbox', { name: 'Weekly limit per member, US dollars' }))
    .toHaveValue('25');
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
});

test('duplicate catalog entries show the models refusal above Save changes', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  const catalog = openRouterModels(1);
  catalog.data.splice(1, 0, { ...catalog.data[0] });
  await server.provider.queue('/openrouter.ai/api/v1/models', { status: 200, json: catalog });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await studio.getByRole('button', { name: 'Allow all 2 shown', exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Each model can be listed once.');
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  expect(await server.as(server.accounts.admin.email).request('/admin/assistant')).toEqual({
    status: 200,
    body: {
      enabled: true,
      sendRows: true,
      ownKeys: true,
      defaultModel: null,
      defaultWeeklyLimitUsd: null,
      models: [],
      limits: [],
      keys: [
        {
          provider: 'openrouter',
          label: '••••aaaa',
          updatedAt: expect.any(Number),
          readable: true,
        },
      ],
    },
  });
});
