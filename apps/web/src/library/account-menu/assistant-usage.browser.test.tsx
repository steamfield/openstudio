/** Exercises weekly assistant spend in the account menu through real priced turns. */

import type { OrganizationModel } from '@openstudio/assistant/proxy-wire';
import { logRequests } from '@openstudio/test-network/request-log';
import { expect, onTestFinished, test, vi } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { network } from '../../test/network/browser';
import { holdStudioRequest, STUDIO_V1 } from '../../test/network/studio-server';
import { enableAssistant, json, spend } from '../../test/organization-assistant';
import { settleOverlays } from '../../test/overlay-motion';
import { renderStudio } from '../../test/studio';

const kimi: OrganizationModel = {
  provider: 'openrouter',
  id: 'moonshotai/kimi-k3.1-pro',
  label: 'Kimi K3.1 Pro',
  pricing: { input: 3, output: 15 },
  contextLength: 256000,
};

/** Read the whole profile and every line of optional usage, in order. */
async function openMenu(studio: Awaited<ReturnType<typeof renderStudio>>, name = 'Ada') {
  await studio.getByRole('button', { name, exact: true }).click();
  const profile = studio.getByText(
    new RegExp(`^${name}${name.toLowerCase()}@example\\.org(?:Admin|Member) of Metro Desk`),
  );
  const usage = studio.getByRole('region', { name: 'Assistant usage' });
  return () => profile.element().textContent + (usage.query()?.textContent ?? '');
}

test('menu spend moves from near the limit to exhausted, then to no weekly limit', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi], defaultWeeklyLimitUsd: 0.5 });
  const ada = server.accounts.admin.email;
  await spend(server, ada, kimi.id, 100000, 10000);
  const studio = await renderStudio({ hash: '#/' });
  let details = await openMenu(studio);
  await expect
    .poll(details)
    .toBe(
      'Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.45 of $0.50$0.05 left, 110k tokens. Resets Monday 00:00 UTC.',
    );
  const meter = studio.getByRole('meter', { name: "90% of this week's limit", exact: true });
  await expect.element(meter).toHaveAttribute('aria-valuenow', '90');
  await studio.userEvent.keyboard('{Escape}');
  await spend(server, ada, kimi.id, 20000, 0);
  details = await openMenu(studio);
  await expect
    .poll(details)
    .toBe(
      "Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.51 of $0.50130k tokens this week.You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    );
  await expect
    .element(studio.getByRole('meter', { name: "100% of this week's limit", exact: true }))
    .toHaveAttribute('aria-valuenow', '100');
  await studio.userEvent.keyboard('{Escape}');
  expect(
    (
      await server.request(
        '/admin/assistant',
        json('PUT', {
          enabled: true,
          sendRows: true,
          ownKeys: true,
          defaultModel: { provider: kimi.provider, id: kimi.id },
          defaultWeeklyLimitUsd: null,
        }),
      )
    ).status,
  ).toBe(200);
  details = await openMenu(studio);
  await expect
    .poll(details)
    .toBe(
      'Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.51No weekly limit. 130k tokens. The week starts again Monday 00:00 UTC.',
    );
  await expect.element(studio.getByRole('meter')).not.toBeInTheDocument();
});

test('an assistant that has never been enabled adds no account header section', async () => {
  await accountsServer();
  const configRead = Promise.withResolvers<void>();
  const paths = logRequests(
    network,
    ({ pathname }) =>
      pathname === `${STUDIO_V1}/assistant` || pathname === `${STUDIO_V1}/me/assistant-usage`,
  );
  // The server answers the settings read itself (nothing is held or changed), so the test
  // listens for the answer instead of standing between it and the app.
  const readSettings = async ({ request, response }: { request: Request; response: Response }) => {
    if (new URL(request.url).pathname !== `${STUDIO_V1}/assistant`) return;
    await response.clone().json();
    configRead.resolve();
  };
  network.events.on('response:bypass', readSettings);
  onTestFinished(() => network.events.removeListener('response:bypass', readSettings));
  const studio = await renderStudio({ hash: '#/' });
  const details = await openMenu(studio);
  await configRead.promise;
  await studio.userEvent.keyboard('{Home}{ArrowDown}');
  await expect
    .element(studio.getByRole('menuitem', { name: 'Change password', exact: true }))
    .toHaveFocus();
  expect((await paths.sent()).map(({ url }) => new URL(url).pathname)).toEqual([
    '/_studio/v1/assistant',
  ]);
  await expect.poll(details).toBe('Adaada@example.orgAdmin of Metro Desk');
  await expect.element(studio.getByRole('meter')).not.toBeInTheDocument();
});

test('a member sees assistant usage and no Admin actions', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { models: [kimi], defaultWeeklyLimitUsd: 0.5 });
  await spend(server, server.accounts.member.email, kimi.id, 100000, 10000);
  const studio = await renderStudio({ hash: '#/' });
  const details = await openMenu(studio, 'Bea');
  await expect
    .poll(details)
    .toBe(
      'Beabea@example.orgMember of Metro DeskAssistantThis week: $0.45 of $0.50$0.05 left, 110k tokens. Resets Monday 00:00 UTC.',
    );
  await expect
    .element(studio.getByRole('meter', { name: "90% of this week's limit", exact: true }))
    .toHaveAttribute('aria-valuenow', '90');
  expect(
    studio
      .getByRole('menu', { name: 'Account', exact: true })
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Agent tokens', 'Change password', 'Sign out']);
  await expect
    .element(studio.getByRole('group', { name: 'Admin', exact: true }))
    .not.toBeInTheDocument();
});

test('the admin actions stay in place while assistant usage loads', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi], defaultWeeklyLimitUsd: 0 });
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  onTestFinished(() => held.resolve());
  network.use(
    holdStudioRequest('/me/assistant-usage', held.promise, { onHeld: () => requested.resolve() }),
  );
  const studio = await renderStudio({ hash: '#/' });
  const details = await openMenu(studio);
  await requested.promise;
  const menu = studio.getByRole('menu', { name: 'Account' });
  const bounds = () => menu.element().getBoundingClientRect().toJSON();
  await settleOverlays();
  const before = bounds();
  const pending = studio.getByRole('status', { name: 'Loading assistant usage' });
  await expect.element(pending).toBeVisible();
  await expect.poll(details).toBe('Adaada@example.orgAdmin of Metro Desk');
  held.resolve();
  await expect
    .poll(details)
    .toBe(
      "Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.00 of $0.000 tokens this week.You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    );
  await expect
    .element(studio.getByRole('meter', { name: "100% of this week's limit", exact: true }))
    .toHaveAttribute('aria-valuenow', '100');
  await expect.element(pending).not.toBeInTheDocument();
  expect(bounds()).toEqual(before);
});

test('a signed-out usage request leaves only the profile and does not warn', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi] });
  const requested = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  const warned = vi.spyOn(console, 'warn');
  onTestFinished(() => {
    held.resolve();
    warned.mockRestore();
  });
  network.use(
    holdStudioRequest('/me/assistant-usage', held.promise, { onHeld: () => requested.resolve() }),
  );
  const studio = await renderStudio({ hash: '#/' });
  const details = await openMenu(studio);
  await requested.promise;
  await server.signOut(server.accounts.admin.email);
  held.resolve();
  // Await the transport's real signed-out response before checking the quiet optional section.
  await expect.poll(async () => (await server.request('/me/assistant-usage')).status).toBe(401);
  await expect
    .element(studio.getByRole('status', { name: 'Loading assistant usage' }))
    .not.toBeInTheDocument();
  await expect.poll(details).toBe('Adaada@example.orgAdmin of Metro Desk');
  expect(
    warned.mock.calls.filter(([message]) => message === 'Could not read assistant usage.'),
  ).toEqual([]);
});
