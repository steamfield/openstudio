/** Covers weekly model joins and historical labels through priced server usage. */
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { accountsServer } from '../../../test/local-server';
import { enableAssistant, json, spend } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const kimi = 'moonshotai/kimi-k3.1-pro';
const deepseek = 'deepseek/deepseek-v4.1-flash-1017';

/** Asserts the complete table through accessible cell roles. */
async function rows(studio: Studio, table: string, expected: string[][]) {
  await expect
    .poll(() =>
      studio
        .getByRole('table', { name: table, exact: true })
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
    .toEqual(expected);
}

test('By model joins both weeks in Cost and Tokens while Usage stays in this week', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, {
    defaultModel: { provider: 'openrouter', id: kimi },
    defaultWeeklyLimitUsd: 0.5,
  });
  await server.seedUsage([
    {
      email: server.accounts.member.email,
      provider: 'openrouter',
      model: kimi,
      weeksAgo: 1,
      inputTokens: 200000,
      outputTokens: 20000,
    },
    {
      email: server.accounts.admin.email,
      provider: 'openrouter',
      model: deepseek,
      weeksAgo: 1,
      inputTokens: 50000,
      outputTokens: 5000,
    },
  ]);
  await spend(server, server.accounts.member.email, kimi, 100000, 10000);
  await spend(server, server.accounts.admin.email, deepseek, 10000, 1000);
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const usage = [
    ['Bea', 'Kimi K3.1 Pro', '$0.45', '110k', '$0.50 default', '', 'Set limit'],
    ['Ada', 'DeepSeek V4.1 Flash', '$0.00', '11k', '$0.50 default', '', 'Set limit'],
  ];
  await rows(studio, 'Usage', usage);
  await expect
    .element(studio.getByRole('heading', { name: 'By model', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('Cost in US dollars', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('radio', { name: 'Cost', exact: true })).toBeChecked();
  await rows(studio, 'By model', [
    ['Ada', 'DeepSeek V4.1 Flash', '0.01', '0.00', '11k'],
    ['Bea', 'Kimi K3.1 Pro', '0.90', '0.45', '110k'],
  ]);
  expect(
    studio
      .getByRole('table', { name: 'By model', exact: true })
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Member', 'Model', 'Last week', 'This week', 'Tokens this week']);
  await studio
    .getByRole('radiogroup', { name: 'Show usage as' })
    .getByText('Tokens', { exact: true })
    .click();
  await expect.element(studio.getByRole('radio', { name: 'Tokens', exact: true })).toBeChecked();
  await expect.element(studio.getByText('Tokens, input and output', { exact: true })).toBeVisible();
  await rows(studio, 'By model', [
    ['Ada', 'DeepSeek V4.1 Flash', '55k', '11k', '11k'],
    ['Bea', 'Kimi K3.1 Pro', '220k', '110k', '110k'],
  ]);
  await rows(studio, 'Usage', usage);
  await studio
    .getByRole('radiogroup', { name: 'Show usage as' })
    .getByText('Cost', { exact: true })
    .click();
  await rows(studio, 'By model', [
    ['Ada', 'DeepSeek V4.1 Flash', '0.01', '0.00', '11k'],
    ['Bea', 'Kimi K3.1 Pro', '0.90', '0.45', '110k'],
  ]);
});

test('zero-spend members stay visible and historical models use ids after allowlist removal', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, {
    defaultModel: { provider: 'openrouter', id: kimi },
    defaultWeeklyLimitUsd: 0.5,
  });
  await server.seedUsage([
    {
      email: server.accounts.admin.email,
      provider: 'openrouter',
      model: deepseek,
      weeksAgo: 1,
      inputTokens: 50000,
      outputTokens: 5000,
    },
  ]);
  await spend(server, server.accounts.member.email, kimi, 100000, 10000);
  const admin = server.as(server.accounts.admin.email);
  expect(await admin.request('/admin/assistant/models', json('PUT', { models: [] }))).toEqual({
    status: 200,
    body: [],
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, 'Usage', [
    ['Bea', kimi, '$0.45', '110k', '$0.50 default', '', 'Set limit'],
    ['Ada', '', '$0.00', '0', '$0.50 default', '', 'Set limit'],
  ]);
  await rows(studio, 'By model', [
    ['Ada', deepseek, '0.01', '0.00', '0'],
    ['Bea', kimi, '0.00', '0.45', '110k'],
  ]);
  await studio
    .getByRole('radiogroup', { name: 'Show usage as' })
    .getByText('Tokens', { exact: true })
    .click();
  await rows(studio, 'By model', [
    ['Ada', deepseek, '55k', '0', '0'],
    ['Bea', kimi, '0', '110k', '110k'],
  ]);
});
