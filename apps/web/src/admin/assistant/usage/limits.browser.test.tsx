/** Exercises member budgets through the real admin page and accounts server. */
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { createAccountsApi } from '../../../accounts/api';
import { openStore } from '../../../store/open-store';
import { accountsServer } from '../../../test/local-server';
import { enableAssistant, json, spend } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';
import { AssistantUsage } from './AssistantUsage';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const kimi = 'moonshotai/kimi-k3.1-pro';
const deepseek = 'deepseek/deepseek-v4.1-flash-1017';

/** Starts the priced workspace and records both members' current-week turns. */
async function workspace() {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, {
    defaultModel: { provider: 'openrouter', id: kimi },
    defaultWeeklyLimitUsd: 0.5,
  });
  await spend(server, server.accounts.member.email, kimi, 100000, 10000);
  await spend(server, server.accounts.admin.email, deepseek, 10000, 1000);
  return server;
}

/** Asserts every cell in the accessible table, including the empty meter's text. */
async function rows(studio: Studio, expected: string[][]) {
  await expect
    .poll(() =>
      studio
        .getByRole('table', { name: 'Usage', exact: true })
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
const bea = ['Bea', 'Kimi K3.1 Pro', '$0.45', '110k', '$0.50 default', '', 'Set limit'];
const ada = ['Ada', 'DeepSeek V4.1 Flash', '$0.00', '11k', '$0.50 default', '', 'Set limit'];

/** Scopes controls to Bea's accessible row. */
function beaRow(studio: Studio) {
  return studio
    .getByRole('table', { name: 'Usage', exact: true })
    .getByRole('row', { name: /^Bea / });
}

test('cost comes first in the whole Usage table and Monday is formatted in UTC', async () => {
  const server = await workspace();
  const report = await server.request('/admin/assistant/usage');
  const { weekStart } = await report.json();
  const date = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(weekStart);
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect
    .element(
      studio.getByText(
        `This week, from Monday ${date}: $0.45 spent across the workspace. Resets Monday 00:00 UTC.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  await rows(studio, [bea, ada]);
  expect(
    studio
      .getByRole('table', { name: 'Usage', exact: true })
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Member', 'Mostly uses', 'This week', 'Tokens', 'Weekly limit', 'Used', 'Actions']);
  await expect
    .element(beaRow(studio).getByRole('meter', { name: '90% of weekly limit' }))
    .toHaveAttribute('aria-valuenow', '90');
});

test('Bea gets her own limit, clears it for no limit, then returns to the default', async () => {
  const server = await workspace();
  const admin = server.as(server.accounts.admin.email);
  const members = await server.request('/admin/members');
  const memberId: string = (await members.json()).find(
    (member: { name: string }) => member.name === 'Bea',
  ).id;
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, [bea, ada]);
  await beaRow(studio).getByRole('button', { name: 'Set limit' }).click();
  await studio.getByRole('textbox', { name: "Bea's weekly limit, US dollars" }).fill('5');
  await studio.getByRole('button', { name: 'Save limit' }).click();
  await rows(studio, [[...bea.slice(0, 4), '$5.00 for Bea', '', 'ChangeUse default'], ada]);
  await expect
    .element(beaRow(studio).getByRole('meter', { name: '9% of weekly limit' }))
    .toHaveAttribute('aria-valuenow', '9');
  const settings = await server.request('/admin/assistant');
  expect((await settings.json()).limits).toEqual([{ memberId, weeklyUsd: 5 }]);
  await beaRow(studio).getByRole('button', { name: 'Change', exact: true }).click();
  await studio.getByRole('textbox', { name: "Bea's weekly limit, US dollars" }).fill('');
  await studio.getByRole('button', { name: 'Save limit' }).click();
  await rows(studio, [[...bea.slice(0, 4), 'No limit for Bea', '', 'Use default'], ada]);
  await expect.element(beaRow(studio).getByRole('meter')).not.toBeInTheDocument();
  await beaRow(studio).getByRole('button', { name: 'Use default' }).click();
  await rows(studio, [bea, ada]);
  const restored = await admin.request('/admin/assistant');
  expect(restored.body).toEqual(expect.objectContaining({ limits: [] }));
});

test('the inline help names the default and Cancel restores the unchanged row', async () => {
  await workspace();
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, [bea, ada]);
  await beaRow(studio).getByRole('button', { name: 'Set limit' }).click();
  await expect
    .element(
      studio.getByText(
        'Clear the field for no limit. Use default puts Bea back on the $0.50 default.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(studio.getByText('USD a week, for Bea only', { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: "Bea's weekly limit, US dollars" }).fill('5');
  await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
  await rows(studio, [bea, ada]);
  await expect
    .element(studio.getByRole('textbox', { name: "Bea's weekly limit, US dollars" }))
    .not.toBeInTheDocument();
});

test('a saved default reloads the existing table and its meter without navigation', async () => {
  await workspace();
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const { token } = await openStore();
  if (!token) throw new Error('Expected an accounts token.');
  const api = createAccountsApi({ base: location.origin, fetch: globalThis.fetch, token });
  await studio.rerender(<AssistantUsage api={api} saved={0} />);
  await rows(studio, [bea, ada]);
  const settings = await api.assistantSettings();
  await api.setAssistantPolicy({
    enabled: settings.enabled,
    sendRows: settings.sendRows,
    ownKeys: settings.ownKeys,
    defaultModel: settings.defaultModel,
    defaultWeeklyLimitUsd: 1,
  });
  await studio.rerender(<AssistantUsage api={api} saved={1} />);
  await rows(studio, [
    bea.map((cell) => (cell === '$0.50 default' ? '$1.00 default' : cell)),
    ada.map((cell) => (cell === '$0.50 default' ? '$1.00 default' : cell)),
  ]);
  await expect
    .element(beaRow(studio).getByRole('meter', { name: '45% of weekly limit' }))
    .toHaveAttribute('aria-valuenow', '45');
});

test('an invalid precision is refused and saving a removed member reloads a former member', async () => {
  const server = await workspace();
  const members = await server.request('/admin/members');
  const memberId: string = (await members.json()).find(
    (member: { name: string }) => member.name === 'Bea',
  ).id;
  const admin = server.as(server.accounts.admin.email);
  expect(
    await admin.request(`/admin/assistant/limits/${memberId}`, json('PUT', { weeklyUsd: 25.555 })),
  ).toEqual({
    status: 400,
    body: {
      error: {
        code: 'invalid_input',
        message: 'Enter a weekly limit in dollars, such as 25.',
        requestId: expect.any(String),
        issues: [{ path: 'weeklyUsd', message: 'Enter a weekly limit in dollars, such as 25.' }],
      },
    },
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, [bea, ada]);
  await beaRow(studio).getByRole('button', { name: 'Set limit' }).click();
  expect(await admin.request(`/admin/members/${memberId}`, { method: 'DELETE' })).toEqual({
    status: 204,
    body: null,
  });
  await studio.getByRole('button', { name: 'Save limit' }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('That member is no longer on this server.');
  await rows(studio, [['Former member', 'Kimi K3.1 Pro', '$0.45', '110k', '', '', ''], ada]);
  await expect.element(studio.getByRole('button', { name: 'Save limit' })).not.toBeInTheDocument();
});
