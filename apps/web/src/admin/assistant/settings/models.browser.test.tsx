/** Exercises searching, filtering and saving catalog allowances through the real app. */
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { accountsServer } from '../../../test/local-server';
import { enableAssistant } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';
import { allowedEntry, entryCells, openRouterModels } from './catalog-fixture';

test('search by name and id, filter and allow shown models, then persist the complete policy in list order', async () => {
  // One chain on purpose: the save writes the allowed set and default the searches built, the
  // reload reads that save, and the last edits act on the reloaded policy. Each part alone would
  // repeat the accounts server and 300-model catalog (about 1.2 s).
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const search = studio.getByRole('textbox', { name: 'Search models', exact: true });
  const fixture = openRouterModels(300).data;
  await expect.element(studio.getByText('0 of 300 allowed', { exact: true })).toBeVisible();
  await search.fill('deepseek');
  await expect.poll(() => modelRows(studio)).toEqual(fixture.slice(0, 2).map(entryCells));
  await expect.element(studio.getByText('Showing 2 of 300', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Allow all 2 shown', exact: true }).click();
  await search.fill('kimi');
  await expect.poll(() => modelRows(studio)).toEqual([entryCells(fixture[2])]);
  studio.getByRole('checkbox', { name: 'Allow K3.1 Pro', exact: true }).element().focus();
  await studio.userEvent.keyboard('[Space]');
  await search.fill('');
  await studio.getByText('Allowed only', { exact: true }).click();
  await expect.poll(() => modelRows(studio)).toEqual(fixture.slice(0, 3).map(entryCells));
  await studio.getByRole('button', { name: /Default model/ }).click();
  expect(
    page
      .getByRole('option')
      .elements()
      .map((option) => option.textContent),
  ).toEqual(fixture.slice(0, 3).map((entry) => allowedEntry(entry).label));
  await page.getByRole('option', { name: 'DeepSeek V4.1 Flash', exact: true }).click();
  // The seed enables the assistant; exercise the switch in both directions.
  await studio.getByText('Assistant on', { exact: true }).click();
  await studio.getByText('Assistant on', { exact: true }).click();
  await studio.getByText('Members may not use their own key', { exact: true }).click();
  await studio.getByRole('textbox', { name: 'Weekly limit per member, US dollars' }).fill('0.5');
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const admin = server.as(server.accounts.admin.email);
  expect(await admin.request('/admin/assistant')).toEqual({
    status: 200,
    body: {
      enabled: true,
      sendRows: true,
      ownKeys: false,
      defaultModel: { provider: 'openrouter', id: fixture[0].id },
      defaultWeeklyLimitUsd: 0.5,
      models: fixture.slice(0, 3).map(allowedEntry),
      keys: [
        {
          provider: 'openrouter',
          label: '••••aaaa',
          updatedAt: expect.any(Number),
          readable: true,
        },
      ],
      limits: [],
    },
  });
  await studio.unmount();
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  const remount = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(remount.getByText('3 of 300 allowed', { exact: true })).toBeVisible();
  expect(
    remount
      .getByRole('checkbox')
      .elements()
      .filter((element) => element instanceof HTMLInputElement && element.checked)
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Allow DeepSeek V4.1 Flash', 'Allow DeepSeek V4.1 Standard', 'Allow K3.1 Pro']);
  await expect
    .element(remount.getByRole('button', { name: /Default model/ }))
    .toHaveTextContent('DeepSeek V4.1 Flash');
  await expect.element(remount.getByRole('switch', { name: 'Assistant on' })).toBeChecked();
  await expect.element(remount.getByRole('switch', { name: 'Send sample rows' })).toBeChecked();
  await expect
    .element(remount.getByRole('switch', { name: 'Members may not use their own key' }))
    .toBeChecked();
  await expect
    .element(remount.getByRole('textbox', { name: 'Weekly limit per member, US dollars' }))
    .toHaveValue('0.5');
  await expect
    .element(remount.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  remount
    .getByRole('checkbox', { name: 'Allow DeepSeek V4.1 Flash', exact: true })
    .element()
    .focus();
  await remount.userEvent.keyboard('[Space]');
  await expect
    .element(remount.getByRole('button', { name: /Default model/ }))
    .toHaveTextContent('No default model');
  await remount.getByRole('textbox', { name: 'Search models' }).fill('standard');
  await remount.getByRole('button', { name: 'Clear shown', exact: true }).click();
  await remount.getByRole('textbox', { name: 'Search models' }).fill('');
  await remount.getByText('Allowed only', { exact: true }).click();
  await expect.poll(() => modelRows(remount)).toEqual([entryCells(fixture[2])]);
});

test('no search match explains the whole catalog and Clear search restores the field and focus', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(studio.getByText('0 of 300 allowed', { exact: true })).toBeVisible();
  const search = studio.getByRole('textbox', { name: 'Search models', exact: true });
  await search.fill('deepsek-v5');
  await expect
    .element(
      studio.getByText(
        'No models match "deepsek-v5". The search looks at names and model ids across all 300 models.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Allow all shown', exact: true }))
    .toBeDisabled();
  await expect.element(studio.getByText('Showing 0 of 300', { exact: true })).toBeVisible();
  expect(modelRows(studio)).toEqual([]);
  await studio.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect.element(search).toHaveValue('');
  await expect.element(search).toHaveFocus();
  await expect
    .poll(() => modelRows(studio))
    .toEqual(openRouterModels(300).data.slice(0, 300).map(entryCells));
});

/**
 * Reads the full observable model table through row and cell roles. One cell query for the
 * whole table: a locator per row costs about 40 ms each, so 300 rows took 12 s per read.
 */
function modelRows(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const table = studio.getByRole('table', { name: 'Models', exact: true });
  const cells = table.getByRole('cell').elements();
  return table
    .getByRole('row')
    .elements()
    .slice(1)
    .map((row) => cells.filter((cell) => row.contains(cell)).map((cell) => cell.textContent));
}
