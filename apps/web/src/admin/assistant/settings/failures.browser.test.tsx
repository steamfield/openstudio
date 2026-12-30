/** Covers real catalog and settings failures while retaining saved models and draft policy. */
import { http } from 'msw';
import { expect, onTestFinished, test } from 'vitest';
import { commands, page } from 'vitest/browser';
import { accountsServer } from '../../../test/local-server';
import { network } from '../../../test/network/browser';
import { forwardToServer, holdStudioRequest, STUDIO_V1 } from '../../../test/network/studio-server';
import { enableAssistant, json } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';
import { allowedEntry, openRouterModels } from './catalog-fixture';

test('a failed catalog retains allowed rows and stored prices, and Try again loads the full catalog', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server);
  const anthropic = {
    data: [{ id: 'claude-sonnet-5-5', display_name: 'Sonnet' }],
    has_more: false,
  };
  await server.provider.queue('/api.anthropic.com/v1/models', { status: 200, json: anthropic });
  expect(
    (
      await server
        .as(server.accounts.admin.email)
        .request('/admin/assistant/keys/anthropic', json('PUT', { key: 'anthropic-secret' }))
    ).status,
  ).toBe(200);
  await server.provider.queue('/api.anthropic.com/v1/models', { status: 200, json: anthropic });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 529,
    json: { error: { message: 'Overloaded' } },
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect
    .element(studio.getByText("OpenRouter's model list can't be fetched", { exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText(
        'Overloaded Models you already allowed keep working. To allow others, try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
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
      ['', 'Sonnetclaude-sonnet-5-5', 'Anthropic', '$2.00', '$10.00', ''],
      [expect.stringContaining("OpenRouter's model list can't be fetched")],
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
  await expect
    .element(
      studio.getByText('Showing 2 of 2 allowed. The rest of the list shows once it loads', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(studio.getByText('2 allowed', { exact: true })).toBeVisible();
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  await studio.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(studio.getByText('2 of 302 allowed', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByText("OpenRouter's model list can't be fetched", { exact: true }))
    .not.toBeInTheDocument();
});

test('a loading catalog has its own status and a key removed before the request shows the real 404', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server);
  let release: () => void = () => {
    throw new Error('Catalog has not started.');
  };
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  onTestFinished(() => release());
  network.use(holdStudioRequest('/admin/assistant/catalog/openrouter', pending));
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect
    .element(studio.getByText('Loading models from OpenRouter', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('2 allowed', { exact: true })).toBeVisible();
  expect(
    await server
      .as(server.accounts.admin.email)
      .request('/admin/assistant/keys/openrouter', { method: 'DELETE' }),
  ).toEqual({ status: 204, body: null });
  release();
  await expect
    .element(
      studio.getByText(
        'Add an OpenRouter key first. Models you already allowed keep working. To allow others, try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect((await server.provider.requests()).map(({ path }) => path)).toEqual([
    '/openrouter.ai/api/v1/key',
  ]);
});

test('save restores a newly allowed stale default with the page list before writing policy', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  const admin = server.as(server.accounts.admin.email);
  const invalid = await admin.request(
    '/admin/assistant',
    json('PUT', {
      enabled: true,
      sendRows: true,
      ownKeys: true,
      defaultModel: null,
      defaultWeeklyLimitUsd: 25.555,
    }),
  );
  expect(invalid).toEqual({
    status: 400,
    body: {
      error: {
        code: 'invalid_input',
        message: 'Use at most two decimal places for cents, such as 25.50.',
        requestId: expect.any(String),
        issues: [
          {
            path: 'defaultWeeklyLimitUsd',
            message: 'Use at most two decimal places for cents, such as 25.50.',
          },
        ],
      },
    },
  });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(1),
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await studio.getByRole('button', { name: 'Allow all 1 shown', exact: true }).click();
  await studio.getByRole('button', { name: /Default model/ }).click();
  await page.getByRole('option', { name: 'DeepSeek V4.1 Flash', exact: true }).click();
  expect(await admin.request('/admin/assistant/models', json('PUT', { models: [] }))).toEqual({
    status: 200,
    body: [],
  });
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
      defaultModel: { provider: 'openrouter', id: openRouterModels(1).data[0].id },
      defaultWeeklyLimitUsd: null,
      keys: [
        {
          provider: 'openrouter',
          label: '••••aaaa',
          updatedAt: expect.any(Number),
          readable: true,
        },
      ],
      models: [allowedEntry(openRouterModels(1).data[0])],
      limits: [],
    },
  });
});

test('a policy refusal after models commit reloads server models and retains unsaved policy with a field error', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [], defaultModel: null });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(1),
  });
  const admin = server.as(server.accounts.admin.email);
  network.use(
    http.put(
      `${STUDIO_V1}/admin/assistant/models`,
      async ({ request }) => {
        const response = await forwardToServer(request);
        expect(await admin.request('/admin/assistant/models', json('PUT', { models: [] }))).toEqual(
          { status: 200, body: [] },
        );
        return response;
      },
      { once: true },
    ),
  );
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await studio.getByRole('button', { name: 'Allow all 1 shown', exact: true }).click();
  await studio.getByRole('button', { name: /Default model/ }).click();
  await page.getByRole('option', { name: 'DeepSeek V4.1 Flash', exact: true }).click();
  await studio.getByText('Members may not use their own key', { exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Choose a default model from the allowed models.');
  await expect
    .element(studio.getByRole('button', { name: /Default model/ }))
    .toHaveAttribute('aria-describedby', expect.any(String));
  await expect.element(studio.getByText('0 of 1 allowed', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('switch', { name: 'Members may not use their own key' }))
    .toBeChecked();
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Allow all 1 shown', exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
});

test('a failed settings reload after a successful save keeps the saved policy and reports only the refresh failure', async () => {
  const server = await accountsServer({ provider: true });
  network.use(
    http.put(
      `${STUDIO_V1}/admin/assistant`,
      async ({ request }) => {
        const response = await forwardToServer(request);
        // The save has landed. Stop the server before the page reads the settings back.
        network.use(
          http.get(
            `${STUDIO_V1}/admin/assistant`,
            async ({ request: reload }) => {
              await commands.localStop(server.key);
              return forwardToServer(reload);
            },
            { once: true },
          ),
        );
        return response;
      },
      { once: true },
    ),
  );
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await studio.getByText('Assistant on', { exact: true }).click();
  await studio.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Changes saved. The page could not reload the settings.');
  await expect.element(studio.getByRole('switch', { name: 'Assistant on' })).toBeChecked();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Save changes', exact: true }))
    .toBeDisabled();
});
