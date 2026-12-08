/** Exercises the member's workspace assistant through the real accounts server and provider adapters. */
import type { OrganizationAssistant, OrganizationModel } from '@openstudio/assistant/proxy-wire';
import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { afterEach, beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { openStore } from '../store/open-store';
import {
  changeProvider,
  openProviderMenu,
  openSentOptions,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { accountsServer } from '../test/local-server';
import { enableAssistant, json, OPENROUTER_KEY, textFrames } from '../test/organization-assistant';
import { renderStudio } from '../test/studio';
import { forgetKey, keepKey, keyLines } from './keys/vault';
import { writeModelChoice } from './model-choice';
import {
  createOrganizationTransport,
  readOrganization,
  readUsage,
  writeOrganizationModel,
} from './organization';

const CHAT = '/openrouter.ai/api/v1/chat/completions';
const DEEPSEEK = 'deepseek/deepseek-v4.1-flash-1017';
const KIMI = 'moonshotai/kimi-k3.1-pro';
const OFF = 'The assistant is turned off for this workspace. Ask an admin to turn it on.';
const LIMIT = "You've used this week's assistant budget. It resets Monday 00:00 UTC.";

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('anthropic');
  vi.restoreAllMocks();
});

function refusal(message: string): string {
  return `${message}Nothing was changed.Details${message}`;
}

async function open(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  return studio.getByRole('region', { name: 'Assistant', exact: true });
}
async function close(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
}
async function send(studio: Awaited<ReturnType<typeof renderStudio>>, text = 'Describe revenue') {
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill(text);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByRole('log')).toHaveAttribute('aria-busy', 'false');
}
function traffic() {
  const real = globalThis.fetch;
  const requests: {
    method: string;
    path: string;
    status: number;
    body: unknown;
    token: string | null;
    signal: AbortSignal | null | undefined;
  }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const response = String(input).startsWith('https://openrouter.ai/')
      ? Response.json({ error: { message: 'Unexpected direct browser request.' } }, { status: 500 })
      : await real(input, init);
    requests.push({
      method: init?.method ?? 'GET',
      path: String(input).replace(location.origin, ''),
      status: response.status,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      token: new Headers(init?.headers).get('X-OpenStudio-Token'),
      signal: init?.signal,
    });
    return response;
  });
  return requests;
}
async function connectOwnEndpoint(studio: Awaited<ReturnType<typeof renderStudio>>) {
  await changeProvider(studio);
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
}

async function policy(
  server: Awaited<ReturnType<typeof accountsServer>>,
  patch: { enabled?: boolean; sendRows?: boolean },
) {
  const config: OrganizationAssistant = await (await server.request('/assistant')).json();
  return server.as(server.accounts.admin.email).request(
    '/admin/assistant',
    json('PUT', {
      enabled: config.enabled,
      sendRows: config.sendRows,
      ownKeys: config.ownKeys,
      defaultModel: config.defaultModel,
      defaultWeeklyLimitUsd: null,
      ...patch,
    }),
  );
}

async function setup(options: Parameters<typeof enableAssistant>[1] = {}) {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, options);
  const studio = await renderStudio();
  return { server, studio, ada: server.as(server.accounts.admin.email) };
}

it('connects on the workspace key with exactly the allowed models and prices', async () => {
  const { server, studio } = await setup();
  const requests = traffic();
  const panel = await open(studio);
  await expect
    .element(panel.getByRole('button', { name: 'Model: DeepSeek V4.1 Flash', exact: true }))
    .toBeVisible();
  for (const name of ['Connect a provider', 'Sign in with OpenRouter', 'Paste a key'])
    await expect.element(panel.getByText(name, { exact: true })).not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Model: DeepSeek V4.1 Flash', exact: true }).click();
  await expect
    .element(studio.getByRole('listbox'))
    .toHaveTextContent(
      'SuggestedKimi K3.1 Pro256K · $3 / $15DeepSeek V4.1 Flash128K · $0.20 / $0.80',
    );
  expect(
    (await server.provider.requests()).map(({ method, path, body }) => ({ method, path, body })),
  ).toEqual([{ method: 'GET', path: '/openrouter.ai/api/v1/key', body: null }]);
  expect(
    requests
      .filter(({ path }) => path.includes('assistant'))
      .map(({ method, path, status, token }) => ({ method, path, status, token })),
  ).toEqual([
    { method: 'GET', path: '/_studio/v1/assistant', status: 200, token: server.token },
    { method: 'GET', path: '/_studio/v1/me/assistant-usage', status: 200, token: server.token },
  ]);
  expect(requests.filter(({ path }) => path.includes('openrouter.ai'))).toEqual([]);
});

it('edits through the proxy and shows the whole weekly usage menu', async () => {
  const { server, studio } = await setup();
  const requests = traffic();
  for (const exchange of title.exchanges)
    await server.provider.queue(CHAT, { frames: exchange.events.map(({ frame }) => frame) });
  await open(studio);
  await send(studio, 'Retitle it');
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent('Retitle itUpdated the title.Set the title to “Assistant title”Undo');
  await expect
    .element(studio.getByRole('button', { name: 'Assistant title, document menu', exact: true }))
    .toBeVisible();
  const chat = (await server.provider.requests()).filter(({ path }) => path === CHAT);
  expect(
    chat.map(({ headers, body }) => ({
      authorization: headers.authorization,
      cookie: headers.cookie,
      body,
    })),
  ).toEqual(
    title.exchanges.map(() => ({
      authorization: `Bearer ${OPENROUTER_KEY}`,
      cookie: undefined,
      body: expect.objectContaining({ model: DEEPSEEK, stream: true }),
    })),
  );
  expect(
    requests
      .filter(({ path, method }) => method === 'POST' && path.endsWith('/assistant/turn'))
      .map(({ body }) => body),
  ).toEqual(title.exchanges.map(() => expect.objectContaining({ provider: 'openrouter' })));
  expect(requests.filter(({ path }) => path.includes('openrouter.ai'))).toEqual([]);
  const menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.00No weekly limit. 303 tokens. The week starts again Monday 00:00 UTC.This conversation: $0.000Change provider`,
    );
});

it('moves usage from near the weekly limit to reached and preserves the refusal without Retry', async () => {
  const { server, studio, ada } = await setup({
    defaultModel: { provider: 'openrouter', id: KIMI },
    defaultWeeklyLimitUsd: 0.5,
  });
  await server.provider.queue(CHAT, {
    frames: textFrames('Revenue rose each year.', 100000, 10000),
  });
  await open(studio);
  await send(studio);
  let menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.45 of $0.50$0.05 left, 110k tokens. Resets Monday 00:00 UTC.This conversation: $0.450Change provider`,
    );
  await studio.userEvent.keyboard('{Escape}');
  const members = await ada.request('/admin/members');
  expect(members.status).toBe(200);
  if (!Array.isArray(members.body)) throw new Error('Members missing');
  const member = members.body.find((entry) => entry.email === server.accounts.member.email);
  if (!member || typeof member !== 'object' || !('id' in member)) throw new Error('Member missing');
  expect(
    (await ada.request(`/admin/assistant/limits/${member.id}`, json('PUT', { weeklyUsd: 0.4 })))
      .status,
  ).toBe(200);
  await send(studio, 'Again');
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(`Describe revenueRevenue rose each year.Again${refusal(LIMIT)}`);
  await expect
    .element(studio.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  expect(
    (await server.provider.requests()).filter(({ path }) => path === CHAT).map(({ body }) => body),
  ).toEqual([expect.objectContaining({ model: KIMI })]);
  menu = await openProviderMenu(studio);
  await expect
    .element(menu)
    .toHaveTextContent(
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.45 of $0.40110k tokens this week.${LIMIT}This conversation: $0.450Change provider`,
    );
});

it('keeps the connection and vault on organization key and off refusals', async () => {
  const { server, studio } = await setup();
  expect(await keyLines()).toEqual([]);
  await server.provider.queue(CHAT, {
    status: 401,
    json: { error: { message: 'No auth credentials found' } },
  });
  const panel = await open(studio);
  await send(studio);
  await expect
    .element(panel.getByRole('log'))
    .toHaveTextContent(
      `Describe revenue${refusal("OpenRouter refused this server's key. Ask an admin to check it.")}`,
    );
  await expect
    .element(panel.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  expect((await policy(server, { enabled: false })).status).toBe(200);
  await send(studio, 'Again');
  await expect
    .element(panel.getByRole('log'))
    .toHaveTextContent(
      `Describe revenue${refusal("OpenRouter refused this server's key. Ask an admin to check it.")}Again${refusal(OFF)}`,
    );
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .not.toBeInTheDocument();
  expect(await keyLines()).toEqual([]);
});

it('refuses a third answer while two member turns are running', async () => {
  const { server, studio } = await setup();
  const controllers = [new AbortController(), new AbortController()];
  onTestFinished(() => {
    for (const controller of controllers) controller.abort();
  });
  for (const controller of controllers) {
    await server.provider.queue(CHAT, {
      frames: textFrames('Waiting', 1, 1).slice(0, 1),
      hold: true,
    });
    const response = await server.request('/assistant/turn', {
      ...json('POST', {
        provider: 'openrouter',
        request: { model: DEEPSEEK, system: '', messages: [], tools: [], maxTokens: 100 },
      }),
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
  }
  await expect
    .poll(async () =>
      (await server.provider.requests())
        .filter(({ path }) => path === CHAT)
        .map(({ hungUp }) => hungUp),
    )
    .toEqual([false, false]);
  await open(studio);
  await send(studio);
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(
      `Describe revenue${refusal('You have two answers running. Wait for one to finish.')}`,
    );
});

it('stops a workspace reply and hangs up the provider request', async () => {
  const { server, studio } = await setup();
  await server.provider.queue(CHAT, {
    frames: textFrames('Still thinking.', 1, 1).slice(0, 1),
    hold: true,
  });
  const requests = traffic();
  await open(studio);
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Wait');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByRole('log')).toHaveTextContent('WaitStill thinking.Thinking');
  await close(studio);
  await open(studio);
  expect(
    requests
      .filter(({ path }) => path === '/_studio/v1/assistant')
      .map(({ method, status }) => ({ method, status })),
  ).toEqual([{ method: 'GET', status: 200 }]);
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(
      'WaitStill thinking.Stopped. The changes made before that are kept as one step you can undo.',
    );
  expect(
    requests
      .filter(({ path }) => path.endsWith('/assistant/turn'))
      .map(({ signal }) => signal?.aborted),
  ).toEqual([true]);
  await expect
    .poll(async () =>
      (await server.provider.requests())
        .filter(({ path }) => path === CHAT)
        .map(({ hungUp }) => hungUp),
    )
    .toEqual([true]);
});

it('blocks rows by workspace policy and restores the chart choice when allowed again', async () => {
  const { server, studio } = await setup();
  await open(studio);
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await server.provider.queue(CHAT, { frames: textFrames('Rows read.', 1, 1) });
  await send(studio);
  const chats = async () => (await server.provider.requests()).filter(({ path }) => path === CHAT);
  expect(JSON.stringify((await chats())[0].body)).toContain(String(revenueSpec.data[0].revenue));
  await close(studio);
  expect((await policy(server, { sendRows: false })).status).toBe(200);
  await open(studio);
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: no rows', exact: true }))
    .toBeVisible();
  const blocked = await openSentOptions(studio);
  await expect
    .element(blocked.getByRole('switch', { name: 'Send rows for this chart', exact: true }))
    .toBeDisabled();
  await expect
    .element(blocked.getByRole('switch', { name: 'Send rows for this chart', exact: true }))
    .not.toBeChecked();
  await expect
    .element(
      blocked.getByText("This workspace doesn't send rows to the assistant.", { exact: true }),
    )
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await server.provider.queue(CHAT, { frames: textFrames('No rows read.', 1, 1) });
  await send(studio, 'Again');
  const last = (await chats()).at(-1)?.body;
  expect(last).toEqual(expect.objectContaining({ messages: expect.any(Array) }));
  if (!last || typeof last !== 'object' || !('messages' in last) || !Array.isArray(last.messages))
    throw new Error('Messages missing');
  expect(JSON.stringify(last.messages.at(-1))).not.toContain(String(revenueSpec.data[0].revenue));
  await close(studio);
  expect((await policy(server, { sendRows: true })).status).toBe(200);
  await open(studio);
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: rows', exact: true }))
    .toBeVisible();
});

it('uses an own endpoint only after Change provider and returns to the workspace across reopen', async () => {
  const { server, studio } = await setup();
  const real = globalThis.fetch;
  const endpoint: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (!String(input).startsWith('http://localhost:11434/')) return real(input, init);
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
    { provider: 'custom', label: '', remembered: false, baseUrl: 'http://localhost:11434/v1' },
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
    baseUrl: 'http://localhost:11434/v1',
    hostname: location.hostname,
  });
  const statuses: number[] = [];
  const real = globalThis.fetch;
  const endpoint: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (!String(input).startsWith('http://localhost:11434/')) {
      const response = await real(input, init);
      if (String(input).endsWith('/_studio/v1/assistant')) statuses.push(response.status);
      return response;
    }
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
  expect(statuses).toEqual([200, 401]);
  expect(endpoint).toEqual([]);
});

it('ignores a remembered own key when restoring the workspace connection', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  await keepKey('custom', '', {
    remember: true,
    baseUrl: 'http://localhost:11434/v1',
    hostname: location.hostname,
  });
  const real = globalThis.fetch;
  const endpoint: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (!String(input).startsWith('http://localhost:11434/')) return real(input, init);
    endpoint.push(String(input));
    return Promise.resolve(Response.json({ data: [{ id: 'test-model' }] }));
  });
  const studio = await renderStudio();
  await open(studio);
  const menu = await openProviderMenu(studio);
  await expect.element(menu.getByText('Assistant', { exact: true })).toBeVisible();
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

it.each([
  [
    'non-JSON',
    () => new Response('not JSON'),
    "OpenStudio's server sent assistant settings it can't read. Reload the page.",
  ],
  [
    'wrong shape',
    () => Response.json({ enabled: true, models: 'bad' }),
    "OpenStudio's server sent assistant settings it can't read. Reload the page.",
  ],
  [
    '500',
    () => new Response(null, { status: 500 }),
    "OpenStudio's server is not answering. Try again in a minute.",
  ],
  [
    '401',
    () => new Response(null, { status: 401 }),
    'Signed out. Sign in again to use the assistant.',
  ],
  [
    'network',
    () => {
      throw new TypeError('Disconnected');
    },
    "OpenStudio's server is not answering. Try again in a minute.",
  ],
])('shows the %s settings notice and keeps own-key setup available', async (_kind, answer, notice) => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const studio = await renderStudio();
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    String(input).endsWith('/_studio/v1/assistant') ? Promise.resolve(answer()) : real(input, init),
  );
  const opened = await openStore();
  if (!opened.token) throw new Error('No token');
  expect(
    await readOrganization(
      createOrganizationTransport(opened.token, (input, init) => globalThis.fetch(input, init)),
      new AbortController().signal,
    ),
  ).toEqual({ kind: 'failed', message: notice });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText(notice, { exact: true })).toBeVisible();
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

it.each([
  'null',
  'throw',
  'forbidden',
  'twice',
  'empty',
  'non-JSON',
  'abort',
])('handles a %s token refresh without changing the original refusal', async (kind) => {
  const calls: {
    token: string | null;
    method: string | undefined;
    signal: AbortSignal | null | undefined;
  }[] = [];
  const controller = new AbortController();
  const first =
    kind === 'empty'
      ? new Response(null, { status: 403 })
      : kind === 'non-JSON'
        ? new Response('no', { status: 403 })
        : Response.json(
            {
              error: {
                code: kind === 'forbidden' ? 'forbidden' : 'csrf',
                message: 'This page is out of date. Reload it and try again.',
              },
            },
            { status: 403 },
          );
  let refreshes = 0;
  const transport = createOrganizationTransport(
    {
      currentToken: () => 'old',
      async refreshToken() {
        refreshes += 1;
        if (kind === 'throw') throw new Error('Refresh failed');
        if (kind === 'abort') {
          controller.abort();
          controller.signal.throwIfAborted();
        }
        return kind === 'null' ? null : 'new';
      },
    },
    async (_input, init) => {
      calls.push({
        token: new Headers(init?.headers).get('X-OpenStudio-Token'),
        method: init?.method,
        signal: init?.signal,
      });
      return calls.length === 1
        ? first
        : new Response(null, { status: kind === 'twice' ? 403 : 200 });
    },
  );
  if (kind === 'abort')
    await expect(transport.get('/assistant', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  else {
    const originalBody = await first.clone().text();
    const response = await transport.get('/assistant', controller.signal);
    expect([response.status, await response.text()]).toEqual(
      kind === 'null' || kind === 'throw' || kind === 'forbidden'
        ? [403, originalBody]
        : [kind === 'twice' ? 403 : 200, ''],
    );
  }
  expect(refreshes).toBe(kind === 'forbidden' ? 0 : 1);
  expect(
    calls.map(({ token, method, signal }) => ({ token, method, aborted: signal?.aborted })),
  ).toEqual([
    { token: 'old', method: 'GET', aborted: kind === 'abort' },
    ...(['twice', 'empty', 'non-JSON'].includes(kind)
      ? [{ token: 'new', method: 'GET', aborted: false }]
      : []),
  ]);
});

it('propagates transport network failures and aborts while reading settings and usage', async () => {
  const controller = new AbortController();
  const transport = createOrganizationTransport(
    { currentToken: () => 'token', refreshToken: async () => null },
    async () => {
      throw new TypeError('Offline');
    },
  );
  await expect(transport.usage(controller.signal)).rejects.toThrow('Offline');
  expect(await readOrganization(transport, controller.signal)).toEqual({
    kind: 'failed',
    message: "OpenStudio's server is not answering. Try again in a minute.",
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(await readUsage(transport, controller.signal)).toBe(null);
  expect(warn.mock.calls).toEqual([['Could not read assistant usage.', { status: undefined }]]);
  controller.abort();
  await expect(readOrganization(transport, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  await expect(readUsage(transport, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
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

it('keeps an own connection after failed workspace settings and forgets it back to the workspace', async () => {
  const { studio } = await setup();
  const real = globalThis.fetch;
  let unavailable = false;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (String(input).startsWith('http://localhost:11434/'))
      return Promise.resolve(Response.json({ data: [{ id: 'test-model' }] }));
    if (unavailable && String(input).endsWith('/_studio/v1/assistant'))
      return Promise.resolve(new Response(null, { status: 500 }));
    return real(input, init);
  });
  await open(studio);
  await connectOwnEndpoint(studio);
  await changeProvider(studio);
  unavailable = true;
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
  unavailable = false;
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
    String(input).startsWith('http://localhost:11434/')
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
