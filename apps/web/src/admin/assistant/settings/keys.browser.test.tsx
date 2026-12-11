/** Exercises provider credentials and access refusals through the real admin route. */
import { expect, test } from 'vitest';
import { accountsServer } from '../../../test/local-server';
import { OPENROUTER_KEY } from '../../../test/organization-assistant';
import { savedKeyDate } from '../../../test/saved-key-date';
import { renderStudio } from '../../../test/studio';
import { openRouterModels } from './catalog-fixture';

test('a fresh server shows the complete ordered key list, empty models and exact default policy', async () => {
  await accountsServer({ provider: true });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const keys = studio.getByRole('region', { name: 'Provider keys' });
  await expect
    .poll(() =>
      keys
        .getByRole('listitem')
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual([
      'AnthropicNo keyAdd key',
      'OpenAINo keyAdd key',
      'OpenRouterNo keyAdd key',
      'Google GeminiNo keyAdd key',
    ]);
  await expect.element(studio.getByText('0 allowed', { exact: true })).toBeVisible();
  expect(
    studio.getByRole('table', { name: 'Models', exact: true }).getByRole('cell').elements(),
  ).toEqual([]);
  expect(
    ['Assistant on', 'Send sample rows', 'Members may not use their own key'].map((name) => {
      const input = studio.getByRole('switch', { name, exact: true }).element();
      return [name, input instanceof HTMLInputElement && input.checked];
    }),
  ).toEqual([
    ['Assistant on', false],
    ['Send sample rows', true],
    ['Members may not use their own key', false],
  ]);
  await expect
    .element(studio.getByRole('textbox', { name: 'Weekly limit per member, US dollars' }))
    .toHaveValue('');
  await expect
    .element(studio.getByRole('button', { name: 'Save changes', exact: true }))
    .toBeDisabled();
});

test('adding a key clears the credential and loads all 300 catalog models with authenticated requests', async () => {
  const server = await accountsServer({ provider: true });
  await server.provider.queue('/openrouter.ai/api/v1/key', { status: 200, json: { data: {} } });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(300),
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  await row.getByRole('button', { name: 'Add key' }).click();
  await studio.getByLabelText('OpenRouter key', { exact: true }).fill(OPENROUTER_KEY);
  await studio.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect.element(row.getByText(/^Saved /)).toBeVisible();
  await expect
    .poll(() => row.element().textContent)
    .toBe(`OpenRouterSaved ${await savedKeyDate(server)}Replace keyRemove`);
  await expect
    .element(studio.getByLabelText('OpenRouter key', { exact: true }))
    .not.toBeInTheDocument();
  expect(Array.from(document.querySelectorAll('input')).map((input) => input.value)).not.toContain(
    OPENROUTER_KEY,
  );
  expect(document.body.textContent).not.toContain(OPENROUTER_KEY);
  await expect.element(studio.getByText('0 of 300 allowed', { exact: true })).toBeVisible();
  expect(
    (await server.provider.requests()).map(({ method, path, headers, body }) => ({
      method,
      path,
      authorization: headers.authorization,
      body,
    })),
  ).toEqual([
    {
      method: 'GET',
      path: '/openrouter.ai/api/v1/key',
      authorization: `Bearer ${OPENROUTER_KEY}`,
      body: null,
    },
    {
      method: 'GET',
      path: '/openrouter.ai/api/v1/models',
      authorization: `Bearer ${OPENROUTER_KEY}`,
      body: null,
    },
  ]);
});

test.each([
  {
    key: OPENROUTER_KEY,
    refusal:
      'OpenRouter refused this key: “No auth credentials found” Check that you copied all of it.',
  },
  { key: '', refusal: 'Paste the whole API key.' },
  { key: 'x'.repeat(513), refusal: 'Paste the whole API key.' },
])('a refused key keeps its form open: $refusal ($key)', async ({ key, refusal }) => {
  const server = await accountsServer({ provider: true });
  await server.provider.queue('/openrouter.ai/api/v1/key', {
    status: 401,
    json: { error: { message: 'No auth credentials found' } },
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  await row.getByRole('button', { name: 'Add key' }).click();
  const input = studio.getByLabelText('OpenRouter key', { exact: true });
  await input.fill(key);
  await studio.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect.poll(() => row.getByRole('alert').element().textContent).toBe(refusal);
  await expect.element(input).toHaveValue(key);
  await expect.element(input).toHaveAttribute('aria-invalid', 'true');
  await expect.element(row.getByText('No key', { exact: true })).toBeVisible();
  const result = await server.as(server.accounts.admin.email).request('/admin/assistant');
  expect(result).toEqual({
    status: 200,
    body: {
      enabled: false,
      sendRows: true,
      ownKeys: true,
      defaultModel: null,
      defaultWeeklyLimitUsd: null,
      keys: [],
      models: [],
      limits: [],
    },
  });
  await row.getByRole('button', { name: 'Cancel', exact: true }).click();
  await row.getByRole('button', { name: 'Add key' }).click();
  await expect.element(input).toHaveValue('');
});

test('a refused key can be corrected and saved without closing its form', async () => {
  const server = await accountsServer({ provider: true });
  await server.provider.queue('/openrouter.ai/api/v1/key', {
    status: 401,
    json: { error: { message: 'Wrong key' } },
  });
  await server.provider.queue('/openrouter.ai/api/v1/key', { status: 200, json: { data: {} } });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: openRouterModels(1),
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  await row.getByRole('button', { name: 'Add key' }).click();
  const input = studio.getByLabelText('OpenRouter key', { exact: true });
  await input.fill('wrong-key');
  await studio.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect
    .poll(() => row.getByRole('alert').element().textContent)
    .toBe('OpenRouter refused this key: “Wrong key” Check that you copied all of it.');
  await input.fill(OPENROUTER_KEY);
  await studio.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect.element(studio.getByText('0 of 1 allowed', { exact: true })).toBeVisible();
  await expect.element(row.getByText(/^Saved /)).toBeVisible();
  await expect
    .poll(() => row.element().textContent)
    .toBe(`OpenRouterSaved ${await savedKeyDate(server)}Replace keyRemove`);
});

test('a provider outage appears in the key row as the server message', async () => {
  const server = await accountsServer({ provider: true });
  await server.provider.queue('/openrouter.ai/api/v1/key', {
    status: 502,
    json: { error: { message: 'Provider is restarting.' } },
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const row = studio.getByRole('listitem', { name: 'OpenRouter', exact: true });
  await row.getByRole('button', { name: 'Add key' }).click();
  await studio.getByLabelText('OpenRouter key', { exact: true }).fill(OPENROUTER_KEY);
  await studio.getByRole('button', { name: 'Save key', exact: true }).click();
  await expect
    .poll(() => row.getByRole('alert').element().textContent)
    .toBe('Provider is restarting.');
  await expect
    .element(studio.getByLabelText('OpenRouter key', { exact: true }))
    .toHaveValue(OPENROUTER_KEY);
});
