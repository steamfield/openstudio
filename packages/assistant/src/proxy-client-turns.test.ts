/** Proxy client turns: streamed frames, HTTP and transport failures, aborts and the first and last turn of a reply. */

import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { COMPARE_TOOL } from '@openstudio/core/assistant/tool-specs/compare';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperations } from '@openstudio/core/operations/apply';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { expect, it } from 'vitest';
import { sseResponse } from '../test/sse';
import { type ReplyEvent, runReply } from './loop';
import { ProviderError, type ProviderErrorKind, type TurnEvent } from './model-client';
import { createModelClient } from './providers';
import { createProxyClient } from './proxy-client';
import {
  config,
  configTransport,
  failures,
  request,
  signal,
  transport,
} from './proxy-client.test-support';
import {
  formatTurnFrame,
  MAX_TURN_BODY_BYTES,
  ORGANIZATION_PROVIDERS,
  PROXY_HEARTBEAT,
} from './proxy-wire';

const events: TurnEvent[] = [
  { type: 'text', delta: 'Hello café' },
  { type: 'usage', inputTokens: 12, outputTokens: 3, costUsd: 0.002 },
  {
    type: 'done',
    stop: 'end',
    native: { provider: 'openrouter', message: { role: 'assistant', content: 'Hello café' } },
  },
];

async function collect(stream: AsyncIterable<TurnEvent>) {
  const result: TurnEvent[] = [];
  for await (const event of stream) result.push(event);
  return result;
}

async function expectFailure(
  result: Promise<unknown>,
  kind: ProviderErrorKind,
  message: string,
  status?: number,
) {
  await expect(result).rejects.toBeInstanceOf(ProviderError);
  await expect(result).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'openrouter',
    kind,
    message,
    status,
  });
}

const change = { operation: 'text.set', label: 'Set the title to “Annual revenue”' };

const firstTurn: TurnEvent[] = [
  {
    type: 'toolCall',
    id: 'edit',
    name: 'text_set',
    input: { key: 'title', text: 'Annual revenue' },
  },
  {
    type: 'done',
    stop: 'toolCalls',
    native: {
      provider: 'openrouter',
      message: {
        role: 'assistant',
        tool_calls: [
          {
            id: 'edit',
            type: 'function',
            function: { name: 'text_set', arguments: '{"key":"title","text":"Annual revenue"}' },
          },
        ],
      },
    },
  },
];

const lastTurn: TurnEvent[] = [
  { type: 'text', delta: 'Updated the title.' },
  {
    type: 'done',
    stop: 'end',
    native: {
      provider: 'openrouter',
      message: { role: 'assistant', content: 'Updated the title.' },
    },
  },
];

it.each(ORGANIZATION_PROVIDERS)(
  '%s messages equal the direct adapter for text and ordered tool results',
  async (provider) => {
    const direct = await createModelClient(provider, { key: 'dummy-key' });
    const proxy = createProxyClient(
      provider,
      transport(() => {
        throw new Error('Unexpected network');
      }),
    );
    const results = [
      { id: 'a', name: 'inspect', content: 'Result', isError: false },
      { id: 'b', name: 'edit', content: 'Refused', isError: true },
      {
        id: 'c',
        name: 'render_chart',
        content: '```svg\n<svg/>\n```',
        isError: false,
        pngBase64: 'iVBORw0KGgo=',
      },
    ];
    expect({
      provider: proxy.provider,
      user: proxy.userMessage('Hello'),
      assistant: proxy.assistantMessage('Answer'),
      results: proxy.toolResults(results),
      empty: proxy.toolResults([]),
    }).toEqual({
      provider: direct.provider,
      user: direct.userMessage('Hello'),
      assistant: direct.assistantMessage('Answer'),
      results: direct.toolResults(results),
      empty: direct.toolResults([]),
    });
  },
);

it('posts the exact OpenRouter turn body and yields every text, usage and done event', async () => {
  const requests: unknown[] = [];
  const proxy = createProxyClient('openrouter', {
    get: async () => {
      throw new Error('Unexpected GET');
    },
    post: async (path, body, receivedSignal) => {
      requests.push({ path, body, aborted: receivedSignal.aborted });
      return sseResponse(events.map(formatTurnFrame));
    },
  });
  expect(await collect(proxy.streamTurn(request, signal))).toEqual(events);
  expect(requests).toEqual([
    {
      path: '/assistant/turn',
      body: JSON.stringify({ provider: 'openrouter', request }),
      aborted: false,
    },
  ]);
});

it('reads JSON split across chunks and skips intervening heartbeats', async () => {
  const chunks = events.flatMap((event) => {
    const frame = formatTurnFrame(event);
    return [
      PROXY_HEARTBEAT,
      frame.slice(0, 17),
      frame.slice(17, 31),
      frame.slice(31),
      PROXY_HEARTBEAT,
    ];
  });
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse(chunks)),
  );
  expect(await collect(proxy.streamTurn(request, signal))).toEqual(events);
});

it('throws an organization error frame after yielding earlier text', async () => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() =>
      sseResponse([
        formatTurnFrame(events[0]),
        formatTurnFrame({ type: 'error', kind: 'organization', message: 'Ask an admin.' }),
        formatTurnFrame(events[2]),
      ]),
    ),
  );
  const stream = proxy.streamTurn(request, signal)[Symbol.asyncIterator]();
  expect(await stream.next()).toEqual({ done: false, value: events[0] });
  await expectFailure(stream.next(), 'organization', 'Ask an admin.');
});

it.each(failures)(
  'maps HTTP $status $code to $kind with the exact sentence and status',
  async ({ status, code, kind, message }) => {
    const response = Response.json(
      { error: { code, message: status === 401 ? 'Private message' : message } },
      { status },
    );
    const proxy = createProxyClient(
      'openrouter',
      transport(() => response),
    );
    await expectFailure(collect(proxy.streamTurn(request, signal)), kind, message, status);
    expect(response.bodyUsed).toBe(true);
  },
);

it.each([
  '<html>Private server error</html>',
  '{}',
  '{"error":{"code":"over_limit","message":42}}',
])('maps an unreadable HTTP 500 envelope to the network sentence: %s', async (body) => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() => new Response(body, { status: 500 })),
  );
  await expectFailure(
    collect(proxy.streamTurn(request, signal)),
    'network',
    "OpenStudio's server is not answering. Try again in a minute.",
    500,
  );
});

it('maps a transport TypeError to the network sentence and keeps its cause', async () => {
  const cause = new TypeError('Failed to fetch');
  const proxy = createProxyClient(
    'openrouter',
    transport(() => {
      throw cause;
    }),
  );
  const result = collect(proxy.streamTurn(request, signal));
  await expectFailure(
    result,
    'network',
    "OpenStudio's server is not answering. Try again in a minute.",
  );
  await expect(result).rejects.toHaveProperty('cause', cause);
});

it('rejects a stream ending without done after yielding its text', async () => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse([formatTurnFrame(events[0])])),
  );
  const stream = proxy.streamTurn(request, signal)[Symbol.asyncIterator]();
  expect(await stream.next()).toEqual({ done: false, value: events[0] });
  await expectFailure(stream.next(), 'network', 'The connection to the server dropped.');
});

it.each(['application/json', 'text/event-streamish', null])(
  'rejects a 200 non-SSE content type %s',
  async (contentType) => {
    const proxy = createProxyClient(
      'openrouter',
      transport(
        () =>
          new Response(events.map(formatTurnFrame).join(''), {
            headers: contentType ? { 'content-type': contentType } : {},
          }),
      ),
    );
    await expectFailure(
      collect(proxy.streamTurn(request, signal)),
      'network',
      'The connection to the server dropped.',
    );
  },
);

it('rejects an unknown frame type as a network ProviderError', async () => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse(['data: {"type":"futureEvent"}\n\n'])),
  );
  await expectFailure(
    collect(proxy.streamTurn(request, signal)),
    'network',
    'The server sent an assistant event it could not read.',
  );
});

it('rethrows a mid-stream abort as AbortError without wrapping it', async () => {
  const controller = new AbortController();
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse(events.map(formatTurnFrame), 200, controller.signal)),
  );
  const stream = proxy.streamTurn(request, controller.signal)[Symbol.asyncIterator]();
  expect(await stream.next()).toEqual({ done: false, value: events[0] });
  controller.abort();
  const result = stream.next();
  await expect(result).rejects.toBeInstanceOf(DOMException);
  await expect(result).rejects.toMatchObject({
    name: 'AbortError',
    message: controller.signal.reason.message,
  });
  await expect(result).rejects.not.toBeInstanceOf(ProviderError);
});

it.each([false, true])(
  'runs a two-turn tool exchange and keeps the edit when second-turn limited=%s',
  async (limited) => {
    let project = fixture('revenue');
    const initial = project;
    const requests: unknown[] = [];
    const events: ReplyEvent[] = [];
    const refusal = "You've used this week's assistant budget. It resets Monday 00:00 UTC.";
    const proxy = createProxyClient('openrouter', {
      ...configTransport(config),
      post: async (path, body) => {
        requests.push({ path, body: JSON.parse(body) });
        return requests.length === 1
          ? sseResponse(firstTurn.map(formatTurnFrame))
          : limited
            ? Response.json({ error: { code: 'over_limit', message: refusal } }, { status: 429 })
            : sseResponse(lastTurn.map(formatTurnFrame));
      },
    });
    const tools = assistantTools();
    const history = [proxy.assistantMessage('Earlier reply.')];
    const user = proxy.userMessage('Update the title');
    const result = await runReply({
      client: proxy,
      model: 'moonshotai/kimi-k3.1-pro',
      system: 'Help.',
      messages: history,
      request: 'Update the title',
      tools,
      project: () => project,
      apply: (operation) => {
        const applied = applyOperations(project, [operation], {
          newId: () => 'new-id',
          now: () => 0,
        });
        if (!applied.ok) return applied;
        project = applied.project;
        return { ok: true, label: applied.label };
      },
      sendRows: true,
      signal,
      onEvent: (event) => events.push(event),
    });
    const toolMessage = proxy.toolResults([
      { id: 'edit', name: 'text_set', content: change.label, isError: false },
    ]);
    expect(result).toEqual({
      ending: limited
        ? {
            kind: 'providerError',
            error: new ProviderError('organization', 'openrouter', refusal, 429),
          }
        : { kind: 'done' },
      messages: limited
        ? history
        : [
            ...history,
            user,
            firstTurn[1].type === 'done' ? firstTurn[1].native : null,
            toolMessage,
            lastTurn[1].type === 'done' ? lastTurn[1].native : null,
          ],
      changes: [change],
    });
    if (result.ending.kind === 'providerError')
      expect(result.ending.error).toMatchObject({
        kind: 'organization',
        message: refusal,
        status: 429,
      });
    const expected = applyOperations(
      initial,
      [{ name: 'text.set', input: { key: 'title', text: 'Annual revenue' } }],
      { newId: () => 'new-id', now: () => 0 },
    );
    if (!expected.ok) throw new Error(expected.message);
    expect(project).toEqual(expected.project);
    expect(events).toEqual([
      { type: 'change', change },
      ...(limited ? [] : [{ type: 'text', delta: 'Updated the title.' }]),
    ]);
    const sent = (messages: unknown) => ({
      path: '/assistant/turn',
      body: {
        provider: 'openrouter',
        request: {
          model: 'moonshotai/kimi-k3.1-pro',
          system: 'Help.',
          messages,
          tools: [
            ...tools.map(({ name, description, input }) => ({ name, description, input })),
            COMPUTE_TOOL,
            SUGGEST_TOOL,
            COMPARE_TOOL,
          ],
          maxTokens: 65536,
        },
      },
    });
    expect(requests).toEqual([
      sent([...history, user]),
      sent([
        ...history,
        user,
        firstTurn[1].type === 'done' ? firstTurn[1].native : null,
        toolMessage,
      ]),
    ]);
  },
);

it.each(ORGANIZATION_PROVIDERS)(
  '%s posts a render PNG on the next turn only and refuses one that would pass 4 MiB',
  async (provider) => {
    const bodies: string[] = [];
    const frames: TurnEvent[][] = [
      [
        { type: 'toolCall', id: 'r1', name: 'render_chart', input: { format: 'png' } },
        { type: 'toolCall', id: 'r2', name: 'render_chart', input: { format: 'png', target: 'x' } },
        { type: 'done', stop: 'toolCalls', native: { provider, message: { role: 'assistant' } } },
      ],
      [{ type: 'done', stop: 'end', native: { provider, message: { role: 'assistant' } } }],
    ];
    const proxy = createProxyClient(provider, {
      get: async () => {
        throw new Error('Unexpected GET');
      },
      post: async (_path, body) => {
        bodies.push(body);
        return sseResponse((frames[bodies.length - 1] ?? []).map(formatTurnFrame));
      },
    });
    const png = 'A'.repeat(2.5 * 1024 * 1024);
    const result = await runReply({
      client: proxy,
      model: 'new-model',
      system: 'System',
      messages: [],
      request: 'Check the chart',
      tools: [],
      project: () => fixture('revenue'),
      apply: () => ({ ok: false, message: 'No edits in this test.' }),
      sendRows: false,
      signal,
      onEvent: () => {},
      renderChart: {
        definition: { name: 'render_chart', description: 'Draw', input: { type: 'object' } },
        run: async () => ({ ok: true, content: '', pngBase64: png }),
      },
    });
    expect(result.ending).toEqual({ kind: 'done' });
    expect(bodies).toHaveLength(2);
    const sizes = bodies.map((body) => new TextEncoder().encode(body).byteLength);
    expect(sizes[1]).toBeLessThanOrEqual(MAX_TURN_BODY_BYTES);
    expect(sizes[1]).toBeGreaterThan(2.5 * 1024 * 1024);
    expect(bodies[1].split(png).length - 1).toBe(1);
    expect(bodies[1]).toContain('render_chart output was not sent');
    expect(JSON.stringify(result.messages)).not.toContain('AAAA');
    expect(JSON.stringify(result.messages)).toContain('The rendered chart was shown');
  },
);
