/** Covers merged catalogs, organization provider labels and missing model metadata. */
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { accountsServer } from '../../../test/local-server';
import { enableAssistant, json } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';
import { allowedEntry, entryCells, openRouterModels } from './catalog-fixture';

test('merged providers retain catalog order, organization labels and independent duplicate ids', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  const catalog = openRouterModels(1);
  catalog.data[0] = {
    ...catalog.data[0],
    id: 'claude-sonnet-5-5',
    name: 'Anthropic: Sonnet via router',
  };
  const anthropic = {
    data: [{ id: 'claude-sonnet-5-5', display_name: 'Sonnet' }],
    has_more: false,
  };
  const admin = server.as(server.accounts.admin.email);
  await server.provider.queue('/api.anthropic.com/v1/models', { status: 200, json: anthropic });
  expect(
    (
      await admin.request(
        '/admin/assistant/keys/anthropic',
        json('PUT', { key: 'anthropic-secret' }),
      )
    ).status,
  ).toBe(200);
  await server.provider.queue('/api.anthropic.com/v1/models', { status: 200, json: anthropic });
  await server.provider.queue('/openrouter.ai/api/v1/models', { status: 200, json: catalog });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(studio.getByText('0 of 2 allowed', { exact: true })).toBeVisible();
  await expect
    .poll(() => modelRows(studio))
    .toEqual([
      ['', 'Sonnetclaude-sonnet-5-5', 'Anthropic', '$2.00', '$10.00', ''],
      entryCells(catalog.data[0]),
    ]);
  await studio.getByRole('button', { name: /Provider/ }).click();
  expect(
    page
      .getByRole('option')
      .elements()
      .map((option) => option.textContent),
  ).toEqual(['All providers', 'Anthropic', 'OpenRouter']);
  await page.getByRole('option', { name: 'Anthropic', exact: true }).click();
  await expect
    .poll(() => modelRows(studio))
    .toEqual([['', 'Sonnetclaude-sonnet-5-5', 'Anthropic', '$2.00', '$10.00', '']]);
  await studio.getByRole('button', { name: 'Allow all 1 shown', exact: true }).click();
  await studio.getByRole('button', { name: /Provider/ }).click();
  await page.getByRole('option', { name: 'OpenRouter', exact: true }).click();
  await studio.getByRole('button', { name: 'Allow all 1 shown', exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  expect(await admin.request('/admin/assistant')).toEqual({
    status: 200,
    body: {
      enabled: true,
      sendRows: true,
      ownKeys: true,
      defaultModel: null,
      defaultWeeklyLimitUsd: null,
      keys: [
        { provider: 'anthropic', label: '••••cret', updatedAt: expect.any(Number), readable: true },
        {
          provider: 'openrouter',
          label: '••••aaaa',
          updatedAt: expect.any(Number),
          readable: true,
        },
      ],
      limits: [],
      models: [
        {
          provider: 'anthropic',
          id: 'claude-sonnet-5-5',
          label: 'Sonnet',
          pricing: { input: 2, output: 10 },
          contextLength: null,
        },
        allowedEntry(catalog.data[0]),
      ],
    },
  });
});

test('catalog ordering does not mark an unchanged saved allowance list as unsaved', async () => {
  const server = await accountsServer({ provider: true });
  const catalog = openRouterModels(2);
  await enableAssistant(server, { models: catalog.data.slice(0, 2).map(allowedEntry).reverse() });
  await server.provider.queue('/openrouter.ai/api/v1/models', { status: 200, json: catalog });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(studio.getByText('2 of 2 allowed', { exact: true })).toBeVisible();
  await expect.poll(() => modelRows(studio)).toEqual(catalog.data.slice(0, 2).map(entryCells));
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Save changes', exact: true }))
    .toBeDisabled();
});

test('an unpriced model is disabled and a priced model without context stores null', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  const catalog = openRouterModels(2);
  delete catalog.data[0].pricing;
  delete catalog.data[1].context_length;
  await server.provider.queue('/openrouter.ai/api/v1/models', { status: 200, json: catalog });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(studio.getByText('0 of 2 allowed', { exact: true })).toBeVisible();
  await expect.poll(() => modelRows(studio)).toEqual(catalog.data.slice(0, 2).map(entryCells));
  await expect
    .element(studio.getByRole('checkbox', { name: 'Allow DeepSeek V4.1 Flash', exact: true }))
    .toBeDisabled();
  await studio.getByRole('button', { name: 'Allow all 1 shown', exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const response = await server.as(server.accounts.admin.email).request('/admin/assistant');
  expect(response).toEqual({
    status: 200,
    body: {
      enabled: true,
      sendRows: true,
      ownKeys: true,
      defaultModel: null,
      defaultWeeklyLimitUsd: null,
      keys: [
        {
          provider: 'openrouter',
          label: '••••aaaa',
          updatedAt: expect.any(Number),
          readable: true,
        },
      ],
      models: [allowedEntry(catalog.data[1])],
      limits: [],
    },
  });
});

/** Reads the full observable model table through row and cell roles. */
function modelRows(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return studio
    .getByRole('table', { name: 'Models', exact: true })
    .getByRole('row')
    .elements()
    .slice(1)
    .map((row) =>
      page
        .elementLocator(row)
        .getByRole('cell')
        .elements()
        .map((cell) => cell.textContent),
    );
}
