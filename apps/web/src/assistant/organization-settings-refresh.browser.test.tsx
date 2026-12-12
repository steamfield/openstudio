/** Exercises how the assistant reads workspace settings: stale tokens, failed notices, signed-out refresh, stored model choice and usage refresh. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { openProviderMenu, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { accountsServer } from '../test/local-server';
import { enableAssistant, json, textFrames } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';
import { createOrganizationTransport, writeOrganizationModel } from './organization';
import {
  CHAT,
  close,
  DEEPSEEK,
  open,
  refusal,
  send,
  setup,
  traffic,
} from './organization.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('anthropic');
  vi.restoreAllMocks();
});

it('refreshes a stale page token once, sends fresh GET credentials, and reports signed out in the editor', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const requests = traffic();
  const opened = await openStore();
  if (!opened.token) throw new Error('No token');
  const transport = createOrganizationTransport(opened.token, (input, init) =>
    globalThis.fetch(input, init),
  );
  await server.signOut(server.accounts.member.email);
  const fresh = await server.signIn(server.accounts.member.email);
  await server.provider.queue(CHAT, { frames: textFrames('Hello.', 1, 1) });
  const controller = new AbortController();
  const response = await transport.post(
    '/assistant/turn',
    JSON.stringify({
      provider: 'openrouter',
      request: { model: DEEPSEEK, system: '', messages: [], tools: [], maxTokens: 100 },
    }),
    controller.signal,
  );
  expect(response.status).toBe(200);
  await response.text();
  expect(requests.map(({ method, path, status }) => ({ method, path, status }))).toEqual([
    { method: 'POST', path: '/_studio/v1/assistant/turn', status: 403 },
    { method: 'GET', path: './', status: 200 },
    { method: 'POST', path: '/_studio/v1/assistant/turn', status: 200 },
  ]);
  expect((await transport.get('/assistant', controller.signal)).status).toBe(200);
  expect(requests.at(-1)?.token).toBe(fresh.token);
  // Mount with the fresh tag while the server helper retains the original page's routing key.
  const studio = await renderStudio();
  await open(studio);
  await server.signOut(server.accounts.member.email);
  await send(studio);
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(
      `Describe revenue${refusal('Signed out. Sign in again to use the assistant.')}`,
    );
});

it('shows a failed settings notice and keeps own-key setup available', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const studio = await renderStudio();
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    String(input).endsWith('/_studio/v1/assistant')
      ? Promise.resolve(new Response(null, { status: 500 }))
      : real(input, init),
  );
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(
      panel.getByText("OpenStudio's server is not answering. Try again in a minute.", {
        exact: true,
      }),
    )
    .toBeVisible();
  for (const name of ['Sign in with OpenRouter', 'Paste a key', 'Use an endpoint'])
    await expect.element(panel.getByRole('button', { name, exact: true })).toBeVisible();
});

it('keeps the last token usage after a signed-out refresh and reports no-model policy', async () => {
  const { server, studio, ada } = await setup();
  await open(studio);
  let menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.00No weekly limit. 0 tokens. The week starts again Monday 00:00 UTC.Change provider`,
    );
  await studio.userEvent.keyboard('{Escape}');
  const real = globalThis.fetch;
  const warnings: unknown[][] = [];
  vi.spyOn(console, 'warn').mockImplementation((...args) => {
    if (args[0] === 'Could not read assistant usage.') warnings.push(args);
  });
  const signOutOnUsage = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input).endsWith('/me/assistant-usage'))
      await server.signOut(server.accounts.member.email);
    return real(input, init);
  });
  await server.provider.queue(CHAT, { frames: textFrames('Hello.', 1, 1) });
  await send(studio);
  menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.00No weekly limit. 0 tokens. The week starts again Monday 00:00 UTC.This conversation: $0.000Change provider`,
    );
  await expect.poll(() => warnings).toEqual([['Could not read assistant usage.', { status: 401 }]]);
  expect((await ada.request('/admin/assistant/usage')).body).toEqual(
    expect.objectContaining({
      members: expect.arrayContaining([
        expect.objectContaining({ inputTokens: 1, outputTokens: 1 }),
      ]),
    }),
  );
  signOutOnUsage.mockRestore();
  await server.signIn(server.accounts.member.email);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(menu).not.toBeInTheDocument();
  const toggle = studio.getByRole('button', { name: 'Assistant', exact: true });
  await close(studio);
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  expect((await ada.request('/admin/assistant/models', json('PUT', { models: [] }))).status).toBe(
    200,
  );
  await toggle.click();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(
      studio.getByText("This workspace's assistant has no models yet. Ask an admin to add one.", {
        exact: true,
      }),
    )
    .toBeVisible();
});

it.each([
  ['default', false],
  ['empty choice', true],
])('replaces a removed stored model with the %s', async (_name, noDefault) => {
  const { server, studio } = await setup({ ...(noDefault ? { defaultModel: null } : {}) });
  writeOrganizationModel(server.folder, 'removed');
  await open(studio);
  await expect
    .element(
      studio.getByRole('button', {
        name: noDefault ? 'Model: Choose a model' : 'Model: DeepSeek V4.1 Flash',
        exact: true,
      }),
    )
    .toBeVisible();
});

it('drops a pending settings read after switching charts', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const second = newProject({ ...structuredClone(revenueSpec), chrome: { title: 'Second chart' } });
  const studio = await renderStudio({ charts: [second] });
  const real = globalThis.fetch;
  const pending = Promise.withResolvers<Response>();
  let heldSignal: AbortSignal | null | undefined;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (String(input).endsWith('/_studio/v1/assistant') && heldSignal === undefined) {
      heldSignal = init?.signal;
      return pending.promise;
    }
    return real(input, init);
  });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.poll(() => heldSignal !== undefined).toBe(true);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Second chart', exact: true }).click();
  await expect.poll(() => heldSignal?.aborted).toBe(true);
  pending.resolve(
    Response.json({
      enabled: false,
      ownKeys: false,
      sendRows: false,
      models: [],
      defaultModel: null,
    }),
  );
  // The new chart owns a new session and reads the current server policy.
  if ((await studio.getByRole('textbox', { name: 'Request', exact: true }).query()) === null)
    await open(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Model: DeepSeek V4.1 Flash', exact: true }))
    .toBeVisible();
  const menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
  await expect
    .element(menu.getByRole('button', { name: 'Change provider', exact: true }))
    .toBeVisible();
});

it('refreshes usage after a chart suggestion settles on the workspace key', async () => {
  const { studio, server } = await setup();
  await open(studio);
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await server.provider.queue(CHAT, { frames: textFrames('No suggestions.', 50, 5) });
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Suggest a chart');
  await studio
    .getByRole('region', { name: 'Assistant request', exact: true })
    .getByRole('button', { name: 'Suggest charts', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: 'Stop', exact: true }))
    .not.toBeInTheDocument();
  const menu = await openProviderMenu(studio);
  await expect
    .element(
      menu.getByText('No weekly limit. 55 tokens. The week starts again Monday 00:00 UTC.', {
        exact: true,
      }),
    )
    .toBeVisible();
});
