/** Exercises weekly assistant spend in the account menu through real priced turns. */
import type { OrganizationModel } from '@openstudio/assistant/proxy-wire';
import { expect, onTestFinished, test, vi } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { enableAssistant, json, spend } from '../../test/organization-assistant';
import { renderStudio } from '../../test/studio';

const kimi: OrganizationModel = {
  provider: 'openrouter',
  id: 'moonshotai/kimi-k3.1-pro',
  label: 'Kimi K3.1 Pro',
  pricing: { input: 3, output: 15 },
  contextLength: 256000,
};

/** Opens the menu's visible header, whose text includes all usage lines in order. */
async function openMenu(studio: Awaited<ReturnType<typeof renderStudio>>, name = 'Ada') {
  await studio.getByRole('button', { name, exact: true }).click();
  return studio.getByText(
    new RegExp(`^${name}${name.toLowerCase()}@example\\.org(?:Admin|Member) of Metro Desk`),
  );
}

test('menu spend moves from near the limit to exhausted, then to no weekly limit', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi], defaultWeeklyLimitUsd: 0.5 });
  const ada = server.accounts.admin.email;
  await spend(server, ada, kimi.id, 100000, 10000);
  const studio = await renderStudio({ hash: '#/' });
  let header = await openMenu(studio);
  await expect
    .poll(() => header.element().textContent)
    .toBe(
      'Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.45 of $0.50$0.05 left, 110k tokens. Resets Monday 00:00 UTC.',
    );
  const meter = studio.getByRole('meter', { name: "90% of this week's limit", exact: true });
  await expect.element(meter).toHaveAttribute('aria-valuenow', '90');
  await studio.userEvent.keyboard('{Escape}');
  await spend(server, ada, kimi.id, 20000, 0);
  header = await openMenu(studio);
  await expect
    .poll(() => header.element().textContent)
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
  header = await openMenu(studio);
  await expect
    .poll(() => header.element().textContent)
    .toBe(
      'Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.51No weekly limit. 130k tokens. The week starts again Monday 00:00 UTC.',
    );
  await expect.element(studio.getByRole('meter')).not.toBeInTheDocument();
});

test('an assistant that has never been enabled adds no account header section', async () => {
  await accountsServer();
  const send = globalThis.fetch;
  const configRead = Promise.withResolvers<void>();
  const paths: string[] = [];
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input), location.origin).pathname;
    if (path === '/_studio/v1/assistant' || path === '/_studio/v1/me/assistant-usage')
      paths.push(path);
    const response = await send(input, init);
    if (path === '/_studio/v1/assistant') {
      await response.clone().json();
      configRead.resolve();
    }
    return response;
  };
  const studio = await renderStudio({ hash: '#/' });
  const header = await openMenu(studio);
  await configRead.promise;
  await studio.userEvent.keyboard('{Home}{ArrowDown}');
  await expect
    .element(studio.getByRole('menuitem', { name: 'Change password', exact: true }))
    .toHaveFocus();
  expect(paths).toEqual(['/_studio/v1/assistant']);
  await expect
    .poll(() => header.element().textContent)
    .toBe('Adaada@example.orgAdmin of Metro Desk');
  await expect.element(studio.getByRole('meter')).not.toBeInTheDocument();
});

test('a member sees assistant usage and no Admin actions', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { models: [kimi], defaultWeeklyLimitUsd: 0.5 });
  await spend(server, server.accounts.member.email, kimi.id, 100000, 10000);
  const studio = await renderStudio({ hash: '#/' });
  const header = await openMenu(studio, 'Bea');
  await expect
    .poll(() => header.element().textContent)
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

test('usage stays absent until the enabled assistant usage request answers', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi], defaultWeeklyLimitUsd: 0 });
  const send = globalThis.fetch;
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  onTestFinished(() => {
    held.resolve();
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/_studio/v1/me/assistant-usage')) {
      requested.resolve();
      await held.promise;
    }
    return send(input, init);
  };
  const studio = await renderStudio({ hash: '#/' });
  const header = await openMenu(studio);
  await requested.promise;
  await expect
    .poll(() => header.element().textContent)
    .toBe('Adaada@example.orgAdmin of Metro Desk');
  held.resolve();
  await expect
    .poll(() => header.element().textContent)
    .toBe(
      "Adaada@example.orgAdmin of Metro DeskAssistantThis week: $0.00 of $0.000 tokens this week.You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    );
  await expect
    .element(studio.getByRole('meter', { name: "100% of this week's limit", exact: true }))
    .toHaveAttribute('aria-valuenow', '100');
});

test('a signed-out usage request leaves only the profile and does not warn', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi] });
  const send = globalThis.fetch;
  const requested = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  const warned = vi.spyOn(console, 'warn');
  onTestFinished(() => {
    held.resolve();
    warned.mockRestore();
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/_studio/v1/me/assistant-usage')) {
      requested.resolve();
      await held.promise;
    }
    return send(input, init);
  };
  const studio = await renderStudio({ hash: '#/' });
  const header = await openMenu(studio);
  await requested.promise;
  await server.signOut(server.accounts.admin.email);
  held.resolve();
  // Await the transport's real signed-out response before checking the quiet optional section.
  await expect.poll(async () => (await server.request('/me/assistant-usage')).status).toBe(401);
  await expect
    .poll(() => header.element().textContent)
    .toBe('Adaada@example.orgAdmin of Metro Desk');
  expect(
    warned.mock.calls.filter(([message]) => message === 'Could not read assistant usage.'),
  ).toEqual([]);
});

test('an unreadable usage answer omits the section and warns once with the original failure', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { models: [kimi] });
  const send = globalThis.fetch;
  const warned = vi.spyOn(console, 'warn');
  onTestFinished(() => {
    warned.mockRestore();
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const response = await send(input, init);
    return String(input).endsWith('/_studio/v1/me/assistant-usage')
      ? new Response('not JSON', { status: response.status })
      : response;
  };
  const studio = await renderStudio({ hash: '#/' });
  const header = await openMenu(studio);
  await expect
    .poll(() =>
      warned.mock.calls.filter(([message]) => message === 'Could not read assistant usage.'),
    )
    .toEqual([
      [
        'Could not read assistant usage.',
        expect.objectContaining({ name: 'StoreUnavailableError' }),
      ],
    ]);
  await expect
    .poll(() => header.element().textContent)
    .toBe('Adaada@example.orgAdmin of Metro Desk');
  await expect.element(studio.getByRole('meter')).not.toBeInTheDocument();
});
