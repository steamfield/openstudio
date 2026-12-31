/** Exercises the assistant on the workspace key: allowed models and prices, the proxy, weekly usage, refusals, stopping and row policy. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { afterEach, beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { openStore } from '../store/open-store';
import {
  openProviderMenu,
  openSentOptions,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { network } from '../test/network/browser';
import { holdStudioRequest, refuseRequests } from '../test/network/studio-server';
import { openedChartId } from '../test/opened-chart-id';
import { json, OPENROUTER_KEY, textFrames } from '../test/organization-assistant';
import { forgetKey, keyLines } from './keys/vault';
import {
  CHAT,
  close,
  DEEPSEEK,
  OFF,
  open,
  policy,
  refusal,
  send,
  setup,
  traffic,
} from './organization.test-support';

const KIMI = 'moonshotai/kimi-k3.1-pro';

const LIMIT = "You've used this week's assistant budget. It resets Monday 00:00 UTC.";

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

afterEach(async () => {
  await forgetKey('custom');
  await forgetKey('anthropic');
  vi.restoreAllMocks();
});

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
    .toHaveTextContent('Retitle itUpdated the title.Set the title to “Assistant title”AppliedUndo');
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
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.00No weekly limit. 303 tokens. The week starts again Monday 00:00 UTC.Usage this session280 input · 23 output<$0.001Change provider`,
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
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.45 of $0.50$0.05 left, 110k tokens. Resets Monday 00:00 UTC.Usage this session100,000 input · 10,000 output$0.45Change provider`,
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
    .toHaveTextContent(`Describe revenueRevenue rose each year.Again${refusal(LIMIT)}Edit request`);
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
      `AssistantThrough ${server.folder}, on this workspace's key.This week: $0.45 of $0.40110k tokens this week.${LIMIT}Usage this session100,000 input · 10,000 output$0.45Change provider`,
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
      `Describe revenue${refusal("OpenRouter refused this server's key. Ask an admin to check it.")}Edit request`,
    );
  await expect
    .element(panel.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  expect((await policy(server, { enabled: false })).status).toBe(200);
  await send(studio, 'Again');
  await expect
    .element(panel.getByRole('log'))
    .toHaveTextContent(
      `Describe revenue${refusal("OpenRouter refused this server's key. Ask an admin to check it.")}Again${refusal(OFF)}Edit request`,
    );
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .not.toBeInTheDocument();
  expect(await keyLines()).toEqual([]);
});

it('keeps the conversation readable and draft intact while refreshing workspace settings', async () => {
  const { server, studio } = await setup();
  const panel = await open(studio);
  await server.provider.queue(CHAT, { frames: textFrames('Revenue grew.', 1, 1) });
  await send(studio);
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill('By how much?');
  await close(studio);

  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(holdStudioRequest('/assistant', release.promise));
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const status = panel.getByRole('status', { name: 'Connecting' });
  await expect.element(status).toBeVisible();
  await expect
    .element(panel.getByRole('log'))
    .toMatchTextContent(/^Describe revenueRevenue grew[.]$/);
  await expect.element(request).not.toBeInTheDocument();
  await expect.element(panel.getByRole('button', { name: 'Close the assistant' })).toBeEnabled();
  release.resolve();
  await expect.element(request).toHaveValue('By how much?');
  await expect.element(request).toBeEnabled();
  await expect.element(status).not.toBeInTheDocument();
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
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent('WaitStill thinking.Writing a reply');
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
    .toHaveTextContent('WaitStill thinking.Stopped. Nothing changed.Edit requestTry again');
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
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows blocked by workspace', exact: true }),
    )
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
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows on for this chart', exact: true }),
    )
    .toBeVisible();
});

it('offers chart help before opening the assistant when the workspace provides the model', async () => {
  const { server, studio } = await setup({ ownKeys: false });
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await studio.getByRole('button', { name: 'Ask the assistant to suggest charts' }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request' }))
    .toHaveValue(
      'Suggest charts that show what this data says, each with a title and description.',
    );
  await expect
    .element(studio.getByRole('button', { name: 'Model: DeepSeek V4.1 Flash' }))
    .toBeVisible();
  expect((await server.provider.requests()).filter(({ path }) => path === CHAT)).toEqual([]);
});

it('rechecks workspace policy before sharing from an already open panel', async () => {
  const { server, studio } = await setup();
  await open(studio);
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows on for this chart', exact: true }),
    )
    .toBeVisible();
  expect((await policy(server, { sendRows: false })).status).toBe(200);
  await send(studio);
  await expect
    .element(
      studio.getByRole('button', { name: 'What is sent: Rows blocked by workspace', exact: true }),
    )
    .toBeVisible();
  expect((await server.provider.requests()).filter(({ path }) => path === CHAT)).toEqual([]);
});

it.each([
  [1, 'chart', 'Couldn’t check this chart’s sharing choice, so nothing was sent. Try again.'],
  [2, 'chart', 'Couldn’t check this chart’s sharing choice, so the reply stopped. Try again.'],
  [
    1,
    'workspace',
    'Couldn’t check this workspace’s sharing settings, so nothing was sent. Try again.',
  ],
  [
    2,
    'workspace',
    'Couldn’t check this workspace’s sharing settings, so the reply stopped. Try again.',
  ],
] as const)(
  'reports a failed sharing read before round %i for the %s and sends nothing on that round',
  async (round, scope, message) => {
    const { server, studio } = await setup();
    await server.provider.queue(CHAT, {
      frames: title.exchanges[0].events.map(({ frame }) => frame),
    });
    await open(studio);
    const options = await openSentOptions(studio);
    await options.getByText('Send rows for this chart', { exact: true }).click();
    await studio.userEvent.keyboard('{Escape}');
    await expect
      .element(
        studio.getByRole('button', { name: 'What is sent: Rows on for this chart', exact: true }),
      )
      .toBeVisible();
    let reads = 0;
    network.use(
      refuseRequests(
        'GET',
        (path) =>
          scope === 'workspace'
            ? path === '/_studio/v1/assistant'
            : path.startsWith('/_studio/v1/charts/') && path.endsWith('/assistant'),
        { status: 503 },
        () => ++reads === round,
      ),
    );
    await send(studio, 'Retitle it');
    const log = studio.getByRole('log');
    await expect.element(log.getByText(message, { exact: true })).toBeVisible();
    await expect.element(log.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    const { store } = await openStore();
    const id = openedChartId();
    await expect
      .poll(async () => (await store.getAssistant(id))?.transcript.entries.at(-1))
      .toMatchObject({
        status: 'failed',
        error: message,
        retryable: true,
        changes:
          round === 1
            ? []
            : [{ operation: 'text.set', label: 'Set the title to “Assistant title”' }],
      });
    expect(
      (await server.provider.requests())
        .filter(({ path }) => path === CHAT)
        .map(({ body }) => body),
    ).toEqual(round === 1 ? [] : [expect.objectContaining({ model: DEEPSEEK, stream: true })]);
  },
);

it('reports unavailable workspace sharing settings before suggesting charts and pauses rows', async () => {
  const { server, studio } = await setup();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  const panel = await open(studio);
  const options = await openSentOptions(studio);
  await options.getByText('Send rows for this chart', { exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(
      panel.getByRole('button', { name: 'What is sent: Rows on for this chart', exact: true }),
    )
    .toBeVisible();
  network.use(refuseRequests('GET', (path) => path === '/_studio/v1/assistant', { status: 503 }));
  await panel.getByRole('textbox', { name: 'Request', exact: true }).fill('Show the trend');
  await panel.getByRole('button', { name: 'Suggest from this request', exact: true }).click();
  await expect
    .element(
      panel.getByText(
        'Couldn’t check this workspace’s sharing settings, so nothing was sent. Try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
  expect((await server.provider.requests()).filter(({ path }) => path === CHAT)).toEqual([]);
});
