/** Exercises using an own endpoint or key beside the workspace key: when it is offered, what is remembered and how the workspace connection returns. */

import type { OrganizationAssistant, OrganizationModel } from '@openstudio/assistant/proxy-wire';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import {
  changeProvider,
  openProviderMenu,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { recordStudioExchanges, refuseRequests, STUDIO_V1 } from '../test/network/studio-server';
import { enableAssistant, json, textFrames } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { forgetKey, keepKey, keyLines } from './keys/vault';
import { writeModelChoice } from './model-choice';
import { CHAT, close, OFF, open, policy, send, setup, traffic } from './organization.test-support';

async function connectOwnEndpoint(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await changeProvider(studio);
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://assistant.test/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
}

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('anthropic');
  vi.restoreAllMocks();
});

it('uses an own endpoint only after Change provider and returns to the workspace across reopen', async () => {
  const { server, studio } = await setup();
  const real = globalThis.fetch;
  const endpoint: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (!String(input).startsWith('http://assistant.test/')) return real(input, init);
    endpoint.push(init?.method ?? 'GET');
    return Promise.resolve(
      init?.method === 'POST'
        ? sseResponse(textFrames('Hello.', 1, 1))
        : Response.json({ data: [{ id: 'test-model' }] }),
    );
  });
  await open(studio);
  await connectOwnEndpoint(studio);
  let menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent('Custom endpointCustom endpoint, this tab onlyChange providerForget key');
  await studio.userEvent.keyboard('{Escape}');
  await send(studio);
  expect(endpoint).toEqual(['GET', 'GET', 'POST']);
  expect((await server.provider.requests()).filter(({ path }) => path === CHAT)).toEqual([]);
  await close(studio);
  await open(studio);
  menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Custom endpoint', { exact: true })).toBeVisible();
  await menu.getByRole('button', { name: 'Change provider', exact: true }).click();
  await studio.getByRole('button', { name: "Use this workspace's assistant", exact: true }).click();
  menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await close(studio);
  await open(studio);
  menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
  expect(await keyLines()).toEqual([
    { provider: 'custom', label: '', remembered: false, baseUrl: 'http://assistant.test/v1' },
  ]);
});

it('switches the proxy client when the chosen model belongs to Anthropic', async () => {
  const { server, studio, ada } = await setup();
  const key = `sk-ant-${'b'.repeat(64)}`;
  await server.provider.queue('/api.anthropic.com/v1/models', {
    status: 200,
    json: { data: [], has_more: false, first_id: null, last_id: null },
  });
  expect((await ada.request('/admin/assistant/keys/anthropic', json('PUT', { key }))).status).toBe(
    200,
  );
  const config = await server.request('/assistant');
  const policy: OrganizationAssistant = await config.json();
  expect(
    (
      await ada.request(
        '/admin/assistant/models',
        json('PUT', {
          models: [
            ...policy.models,
            {
              provider: 'anthropic',
              id: 'claude-sonnet-5-5',
              label: 'Claude Sonnet 5.5',
              pricing: { input: 3, output: 15 },
              contextLength: 200000,
            },
          ],
        }),
      )
    ).status,
  ).toBe(200);
  const requests = traffic();
  await open(studio);
  await server.provider.queue(CHAT, { frames: textFrames('First reply.', 1, 1) });
  await send(studio, 'First');
  await studio.getByRole('button', { name: 'Model: DeepSeek V4.1 Flash', exact: true }).click();
  await studio.getByRole('option', { name: /Claude Sonnet 5.5/ }).click();
  await server.provider.queue('/api.anthropic.com/v1/messages', {
    status: 529,
    json: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
  });
  await send(studio);
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(
      'FirstFirst reply.Anthropic · claude-sonnet-5-5Describe revenueAnthropic is not answering right now. Try again in a minute, or choose another model.Nothing was changed.DetailsOverloadedTry again',
    );
  expect((await server.provider.requests()).at(-1)).toEqual(
    expect.objectContaining({
      path: '/api.anthropic.com/v1/messages',
      headers: expect.objectContaining({ 'x-api-key': key }),
      body: expect.objectContaining({ model: 'claude-sonnet-5-5' }),
    }),
  );
  expect(
    requests.filter(({ path }) => path.endsWith('/assistant/turn')).map(({ body }) => body),
  ).toEqual([
    expect.objectContaining({ provider: 'openrouter' }),
    expect.objectContaining({ provider: 'anthropic' }),
  ]);
  expect(localStorage.getItem(`openstudio.assistant.organizationModel.${server.folder}`)).toBe(
    'claude-sonnet-5-5',
  );
  await close(studio);
  await open(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Model: Claude Sonnet 5.5', exact: true }))
    .toBeVisible();
});

it('keeps the remembered own-key model after choosing another workspace provider', async () => {
  const models: OrganizationModel[] = [
    {
      provider: 'anthropic',
      id: 'claude-sonnet-5-5',
      label: 'Workspace Claude',
      pricing: { input: 3, output: 15 },
      contextLength: 200000,
    },
    {
      provider: 'openai',
      id: 'gpt-6.1-sol',
      label: 'Workspace GPT',
      pricing: { input: 1, output: 2 },
      contextLength: 200000,
    },
  ];
  const { studio, server, ada } = await setup({ models });
  await server.provider.queue('/api.anthropic.com/v1/models', {
    status: 200,
    json: { data: [], has_more: false, first_id: null, last_id: null },
  });
  expect(
    (
      await ada.request(
        '/admin/assistant/keys/anthropic',
        json('PUT', { key: `sk-ant-${'b'.repeat(64)}` }),
      )
    ).status,
  ).toBe(200);
  await server.provider.queue('/api.openai.com/v1/models', { status: 200, json: { data: [] } });
  expect(
    (
      await ada.request(
        '/admin/assistant/keys/openai',
        json('PUT', { key: `sk-${'b'.repeat(48)}` }),
      )
    ).status,
  ).toBe(200);
  writeModelChoice('anthropic', 'claude-opus-5-5');
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    String(input).startsWith('https://api.anthropic.com/')
      ? Promise.resolve(
          Response.json({
            data: [{ id: 'claude-opus-5-5', display_name: 'Own Claude', created_at: '2026-01-01' }],
            has_more: false,
            first_id: null,
            last_id: null,
          }),
        )
      : real(input, init),
  );
  await open(studio);
  await studio.getByRole('button', { name: 'Model: Workspace Claude', exact: true }).click();
  await studio.getByRole('option', { name: /Workspace GPT/ }).click();
  await changeProvider(studio);
  await studio.getByRole('button', { name: 'Paste a key', exact: true }).click();
  await studio.getByRole('button', { name: 'OpenRouter Provider', exact: true }).click();
  await studio.getByRole('option', { name: 'Anthropic', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Anthropic key', exact: true })
    .fill(`sk-ant-${'c'.repeat(64)}`);
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Model: Own Claude', exact: true }))
    .toBeVisible();
  const menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent('AnthropicAnthropic key ••••cccc, this tab onlyChange providerForget key');
});

it('keeps the workspace connection when reopening signed out with a remembered own key', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  await keepKey('custom', '', {
    remember: true,
    baseUrl: 'http://assistant.test/v1',
    hostname: location.hostname,
  });
  const exchanges = recordStudioExchanges();
  const real = globalThis.fetch;
  const endpoint: string[] = [];
  // The custom endpoint is not the app's own server: its spy stays until the endpoint's network
  // module exists.
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (!String(input).startsWith('http://assistant.test/')) return real(input, init);
    endpoint.push(String(input));
    return Promise.resolve(Response.json({ data: [{ id: 'test-model' }] }));
  });
  const studio = await renderStudio();
  await open(studio);
  let menu = await openProviderMenu(studio);
  await expect
    .element(menu.getByText(`Through ${server.folder}, on this workspace's key.`, { exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await close(studio);
  await server.signOut(server.accounts.member.email);
  await open(studio);
  await expect
    .element(studio.getByText('Signed out. Sign in again to use the assistant.', { exact: true }))
    .toBeVisible();
  menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.00No weekly limit. 0 tokens. The week starts again Monday 00:00 UTC.Change provider`,
    );
  expect(
    exchanges.filter(({ path }) => path === '/_studio/v1/assistant').map(({ status }) => status),
  ).toEqual([200, 401]);
  expect(endpoint).toEqual([]);
});

it('hides every own-key path when the workspace forbids it, including after off', async () => {
  const { studio, server } = await setup({ ownKeys: false });
  await open(studio);
  const menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
  expect(await menu.getByRole('button').all()).toEqual([]);
  await studio.userEvent.keyboard('{Escape}');
  await close(studio);
  expect((await policy(server, { enabled: false })).status).toBe(200);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText(OFF, { exact: true })).toBeVisible();
  for (const name of ['Sign in with OpenRouter', 'Paste a key', 'Use an endpoint'])
    await expect.element(panel.getByRole('button', { name, exact: true })).not.toBeInTheDocument();
});

it('keeps first-run setup without an off notice on a fresh workspace allowing own keys', async () => {
  await accountsServer({ as: 'member', provider: true });
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByText(OFF, { exact: true })).not.toBeInTheDocument();
});

it('keeps an own connection after failed workspace settings and forgets it back to the workspace', async () => {
  const { studio } = await setup();
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    String(input).startsWith('http://assistant.test/')
      ? Promise.resolve(Response.json({ data: [{ id: 'test-model' }] }))
      : real(input, init),
  );
  await open(studio);
  await connectOwnEndpoint(studio);
  await changeProvider(studio);
  network.use(refuseRequests('GET', (path) => path === `${STUDIO_V1}/assistant`, { status: 500 }));
  await studio.getByRole('button', { name: "Use this workspace's assistant", exact: true }).click();
  await expect
    .element(
      studio.getByText("OpenStudio's server is not answering. Try again in a minute.", {
        exact: true,
      }),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
  let menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Custom endpoint', { exact: true })).toBeVisible();
  network.resetHandlers();
  await menu.getByRole('button', { name: 'Forget key', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
  expect(await keyLines()).toEqual([]);
});

it('keeps an own-key choice on its host when another workspace opens in this tab', async () => {
  const { studio } = await setup();
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    String(input).startsWith('http://assistant.test/')
      ? Promise.resolve(Response.json({ data: [{ id: 'test-model' }] }))
      : real(input, init),
  );
  await open(studio);
  await connectOwnEndpoint(studio);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const firstMeta = document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]');
  const second = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(second);
  firstMeta?.remove();
  await studio.rerender(<App key={second.folder} />);
  await studio.getByRole('link', { name: 'Amazon pulls away from its peers', exact: true }).click();
  await open(studio);
  const menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
  await expect
    .element(menu.getByText(`Through ${second.folder}, on this workspace's key.`, { exact: true }))
    .toBeVisible();
});
