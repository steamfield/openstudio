/** Covers unreadable and removed provider credentials through the real server. */
import { logRequests } from '@openstudio/test-network/request-log';
import { HttpResponse, http } from 'msw';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { accountsServer } from '../../../test/local-server';
import { network } from '../../../test/network/browser';
import { STUDIO_V1 } from '../../../test/network/studio-server';
import { enableAssistant, json, OPENROUTER_KEY } from '../../../test/organization-assistant';
import { savedKeyDate } from '../../../test/saved-key-date';
import { renderStudio } from '../../../test/studio';
import { openRouterModels } from './catalog-fixture';

/** Starts a workspace whose saved OpenRouter key this server can no longer decrypt. */
async function unreadableKey() {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server);
  await server.restart({ env: { OPENSTUDIO_SECRET: 'b'.repeat(64) } });
  const catalogs = logRequests(network, (url) =>
    url.pathname.includes('/admin/assistant/catalog/'),
  );
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  return { server, studio, row, catalogs };
}

test('an unreadable key warns and requests no catalog', async () => {
  const { server, studio, row, catalogs } = await unreadableKey();
  await expect
    .element(studio.getByText("The OpenRouter key can't be decrypted", { exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText(
        "OPENSTUDIO_SECRET changed after the key was saved, so this server can't read it. Members can't use OpenRouter models until you enter the key again with Replace key.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .poll(() => row.element().textContent)
    .toBe(`OpenRouterCan't be decrypted ${await savedKeyDate(server)}Replace keyRemove`);
  expect((await server.provider.requests()).map(({ path }) => path)).toEqual([
    '/openrouter.ai/api/v1/key',
  ]);
  expect((await catalogs.sent()).map(({ url }) => url)).toEqual([]);
});

test('replacing an unreadable key saves it and loads the catalog', async () => {
  const { server, studio, row, catalogs } = await unreadableKey();
  await expect.element(row.getByText(/^Can't be decrypted /)).toBeVisible();
  await server.provider.queue('/openrouter.ai/api/v1/key', { status: 200, json: { data: {} } });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  await row.getByRole('button', { name: 'Replace key' }).click();
  await studio.getByLabelText('OpenRouter key', { exact: true }).fill(OPENROUTER_KEY);
  await studio.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect.element(row.getByText(/^Saved /)).toBeVisible();
  await expect
    .poll(() => row.element().textContent)
    .toBe(`OpenRouterSaved ${await savedKeyDate(server)}Replace keyRemove`);
  await expect.element(studio.getByText('2 of 301 allowed', { exact: true })).toBeVisible();
  expect((await catalogs.sent()).map(({ url }) => url)).toEqual([
    `${location.origin}/_studio/v1/admin/assistant/catalog/openrouter`,
  ]);
});

test('removing a key retains the whole allowed list and its stored prices', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server);
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  const admin = server.as(server.accounts.admin.email);

  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(studio.getByText('2 of 301 allowed', { exact: true })).toBeVisible();
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  await row.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(() => row.element().textContent).toBe('OpenRouterNo keyAdd key');
  await expect
    .poll(() =>
      studio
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
        ),
    )
    .toEqual([
      [
        '',
        'DeepSeek V4.1 Flashdeepseek/deepseek-v4.1-flash-1017',
        'OpenRouter',
        '$0.20',
        '$0.80',
        '128K',
      ],
      ['', 'Kimi K3.1 Promoonshotai/kimi-k3.1-pro', 'OpenRouter', '$3.00', '$15.00', '256K'],
    ]);
  expect(await admin.request('/admin/assistant')).toEqual({
    status: 200,
    body: {
      enabled: true,
      sendRows: true,
      ownKeys: true,
      defaultModel: { provider: 'openrouter', id: 'deepseek/deepseek-v4.1-flash-1017' },
      defaultWeeklyLimitUsd: null,
      keys: [],
      limits: [],
      models: [
        {
          provider: 'openrouter',
          id: 'deepseek/deepseek-v4.1-flash-1017',
          label: 'DeepSeek V4.1 Flash',
          pricing: { input: 0.2, output: 0.8 },
          contextLength: 128000,
        },
        {
          provider: 'openrouter',
          id: 'moonshotai/kimi-k3.1-pro',
          label: 'Kimi K3.1 Pro',
          pricing: { input: 3, output: 15 },
          contextLength: 256000,
        },
      ],
    },
  });
});

test('removing a key already removed in another tab leaves the row ready for a new key', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server);
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(3),
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect.element(studio.getByText('2 of 4 allowed', { exact: true })).toBeVisible();
  expect(
    await server
      .as(server.accounts.admin.email)
      .request('/admin/assistant/keys/openrouter', json('DELETE', undefined)),
  ).toEqual({ status: 204, body: null });
  await studio
    .getByRole('listitem', { name: 'OpenRouter', exact: true })
    .getByRole('button', { name: 'Remove' })
    .click();
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  await expect.element(row.getByRole('button', { name: 'Add key' })).toBeEnabled();
  expect(row.element().textContent).toBe('OpenRouterNo keyAdd key');
  expect(studio.getByRole('alert').elements()).toEqual([]);
});

test('a member is refused without rendering Provider keys', async () => {
  await accountsServer({ provider: true, as: 'member' });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Your role does not allow this.');
  await expect
    .element(studio.getByRole('heading', { name: 'Provider keys' }))
    .not.toBeInTheDocument();
});

test('removing a key keeps the new key status when the refresh fails', async () => {
  const { row } = await unreadableKey();
  await expect.element(row.getByRole('button', { name: 'Remove' })).toBeEnabled();
  network.use(http.get(`${STUDIO_V1}/admin/assistant`, () => HttpResponse.error(), { once: true }));
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect.element(row.getByRole('button', { name: 'Add key' })).toBeEnabled();
  expect(row.element().textContent).toBe('OpenRouterNo keyAdd key');
});
