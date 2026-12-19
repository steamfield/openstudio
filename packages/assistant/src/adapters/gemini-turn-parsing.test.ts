/** Gemini adapter turning streamed frames into text, function calls, usage and native messages. */
import { assistantTools } from '@openstudio/core/assistant/tools';
import { describe, expect, it } from 'vitest';
import { sseResponse } from '../../test/sse';
import type { TurnEvent, TurnRequest } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { lowerTools } from '../schema-lowering';
import { expectTurn } from './adapter.test-support';
import { createGeminiClient } from './gemini';
import {
  answerFrames,
  answerGemini,
  collect,
  collectFrames,
  fixture,
  frame,
  recordedStreamText,
  request,
  signal,
  streamRequest,
} from './gemini.test-support';

describe('Gemini streamed messages', () => {
  const firstPart = {
    functionCall: {
      id: 'call-1',
      name: 'text_set',
      args: { field: 'title', value: 'Quarterly Revenue' },
    },
    thoughtSignature: 'EjQKQnVpbHQtaW4tdGhvdWdodC1zaWduYXR1cmUtcmVkYWN0ZWQtMQ==',
  };
  const secondPart = {
    functionCall: { id: 'call-2', name: 'axis_setTitle', args: { axis: 'y', title: 'USD' } },
  };
  const calls = [
    {
      type: 'toolCall',
      id: 'call-1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    { type: 'toolCall', id: 'call-2', name: 'axis_setTitle', input: { axis: 'y', title: 'USD' } },
  ];
  const usage = { type: 'usage', inputTokens: 118, outputTokens: 24 };
  it('emits text deltas and final usage', async () => {
    fixture('gemini/text.json');
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'The chart shows ' },
      { type: 'text', delta: 'quarterly revenue.' },
      { type: 'usage', inputTokens: 36, outputTokens: 7 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [{ text: 'The chart shows ' }, { text: 'quarterly revenue.' }],
          },
        },
      },
    ]);
  });

  it.each(['acceptance-parallel.json', 'acceptance-split-arguments.json'])(
    'returns parallel function calls and preserves the first thought signature: %s',
    async (name) => {
      fixture(`gemini/${name}`);
      expectTurn(
        await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
      ).toEqual([
        ...calls,
        usage,
        {
          type: 'done',
          stop: 'toolCalls',
          native: {
            provider: 'gemini',
            message: { role: 'model', parts: [firstPart, secondPart] },
          },
        },
      ]);
    },
  );

  it('assembles parallel function calls from a stream cut every 7 characters, mid-line and mid-frame', async () => {
    const chunks =
      recordedStreamText('gemini/acceptance-parallel.json').match(/[\s\S]{1,7}/g) ?? [];
    answerGemini(({ request }) => sseResponse(chunks, 200, request.signal));
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      ...calls,
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: { provider: 'gemini', message: { role: 'model', parts: [firstPart, secondPart] } },
      },
    ]);
  });

  it('skips malformed SSE lines and retains the complete function call', async () => {
    fixture('gemini/acceptance-malformed-line.json');
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const events = await collect(client, signal());
    expectTurn(events).toEqual([
      {
        type: 'toolCall',
        id: 'call-1',
        name: 'text_set',
        input: { field: 'title', value: 'Quarterly Revenue' },
      },
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [
              {
                functionCall: {
                  id: 'call-1',
                  name: 'text_set',
                  args: { field: 'title', value: 'Quarterly Revenue' },
                },
                thoughtSignature: firstPart.thoughtSignature,
              },
            ],
          },
        },
      },
    ]);
  });

  it('builds a model text message shaped like a text-only turn', async () => {
    fixture('gemini/max-tokens.json');
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const done = (await collect(client, signal())).at(-1);
    if (done?.type !== 'done') throw new Error('Missing done event');
    expect(
      client.assistantMessage('Revenue increased steadily across all four quarters, led by'),
    ).toEqual(done.native);
  });

  it('sends the signed assistant turn unchanged with the key only in the Gemini header', async () => {
    const replay = fixture('gemini/acceptance-parallel.json');
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const user = client.userMessage('Set the chart title');
    const tools = assistantTools().filter((tool) => tool.name === 'text_set');
    const first: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), messages: [user], tools },
      signal(),
    ))
      first.push(event);
    const native = { role: 'model', parts: [firstPart, secondPart] };
    expectTurn(first).toEqual([
      ...calls,
      usage,
      { type: 'done', stop: 'toolCalls', native: { provider: 'gemini', message: native } },
    ]);

    const result = client.toolResults([
      { id: 'call-1', name: 'text_set', content: 'Title set', isError: false },
      { id: 'call-2', name: 'axis_setTitle', content: 'Axis failed', isError: true },
    ]);
    const second: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), messages: [user, { provider: 'gemini', message: native }, result], tools },
      signal(),
    ))
      second.push(event);
    expectTurn(second).toEqual([
      { type: 'text', delta: 'Updated the title to ' },
      { type: 'text', delta: '"Quarterly Revenue".' },
      { type: 'usage', inputTokens: 164, outputTokens: 10 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [{ text: 'Updated the title to ' }, { text: '"Quarterly Revenue".' }],
          },
        },
      },
    ]);
    expect(
      (await replay.sent())
        .slice(1)
        .map(({ headers }) =>
          Object.entries(headers).filter(([, value]) => value.includes('test-key')),
        ),
    ).toEqual([[['x-goog-api-key', 'test-key']]]);
    expect(
      (await replay.sent()).slice(1).map(({ url, method, headers, body }) => ({
        host: new URL(url).host,
        path: new URL(url).pathname.endsWith('/models/gemini-3.8-flash:streamGenerateContent'),
        alt: new URL(url).searchParams.get('alt'),
        hasKey: new URL(url).searchParams.has('key'),
        method,
        key: headers['x-goog-api-key'],
        body: Object.fromEntries(
          Object.entries(Object.assign({}, body)).filter(([key]) =>
            ['contents', 'systemInstruction', 'generationConfig', 'tools'].includes(key),
          ),
        ),
      })),
    ).toEqual([
      {
        host: 'generativelanguage.googleapis.com',
        path: true,
        alt: 'sse',
        hasKey: false,
        method: 'POST',
        key: 'test-key',
        body: {
          contents: [
            user.message,
            native,
            {
              role: 'user',
              parts: [
                {
                  functionResponse: {
                    id: 'call-1',
                    name: 'text_set',
                    response: { result: 'Title set' },
                  },
                },
                {
                  functionResponse: {
                    id: 'call-2',
                    name: 'axis_setTitle',
                    response: { error: 'Axis failed' },
                  },
                },
              ],
            },
          ],
          systemInstruction: { parts: [{ text: 'System instructions' }] },
          generationConfig: { maxOutputTokens: 4096 },
          tools: [
            {
              functionDeclarations: lowerTools(tools, 'gemini').tools.map(
                ({ name, description, input }) => ({
                  name,
                  description,
                  parametersJsonSchema: input,
                }),
              ),
            },
          ],
        },
      },
    ]);
  });
});

it('assigns distinct IDs to idless Gemini calls and returns those IDs in function responses', async () => {
  const replay = fixture('gemini/acceptance-no-id.json');
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const one = await collect(client, signal());
  const two = await collect(client, signal());
  const calls = [...one, ...two].filter((event) => event.type === 'toolCall');
  expect(calls).toEqual([
    {
      type: 'toolCall',
      id: expect.any(String),
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: expect.any(String),
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
  ]);
  if (calls[0].type !== 'toolCall' || calls[1].type !== 'toolCall')
    throw new Error('Expected two calls');
  expect(calls[0].id).not.toBe(calls[1].id);
  function expectIdlessTurn(events: TurnEvent[], call: TurnEvent) {
    expectTurn(events).toEqual([
      call,
      { type: 'usage', inputTokens: 118, outputTokens: 24 },
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [
              {
                functionCall: {
                  name: 'text_set',
                  args: { field: 'title', value: 'Quarterly Revenue' },
                },
                thoughtSignature: 'EjQKQnVpbHQtaW4tdGhvdWdodC1zaWduYXR1cmUtcmVkYWN0ZWQtMQ==',
              },
            ],
          },
        },
      },
    ]);
  }
  expectIdlessTurn(one, calls[0]);
  expectIdlessTurn(two, calls[1]);

  const response = client.toolResults([
    { id: calls[0].id, name: 'text_set', content: 'First', isError: false },
    { id: calls[1].id, name: 'text_set', content: 'Second', isError: false },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn({ ...request(), messages: [response] }, signal()))
    events.push(event);
  expectTurn(events).toEqual([
    { type: 'text', delta: 'Updated the title to ' },
    { type: 'text', delta: '"Quarterly Revenue".' },
    { type: 'usage', inputTokens: 164, outputTokens: 10 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [{ text: 'Updated the title to ' }, { text: '"Quarterly Revenue".' }],
        },
      },
    },
  ]);
  const sent = (await replay.sent())[2];
  expect(sent.body).toMatchObject({
    contents: [
      {
        role: 'user',
        parts: [
          {
            functionResponse: { id: calls[0].id, name: 'text_set', response: { result: 'First' } },
          },
          {
            functionResponse: { id: calls[1].id, name: 'text_set', response: { result: 'Second' } },
          },
        ],
      },
    ],
  });
});

it('preserves signed thoughts and additional native fields through the lazy factory and replay', async () => {
  const native = {
    role: 'model',
    parts: [
      { thought: true, text: 'Consider the labels.', thoughtSignature: 'signed-thought' },
      { text: 'Done.', thoughtSignature: 'signed-text', partMetadata: { source: 'model' } },
    ],
    continuationToken: 'opaque-token',
  };
  const sent = answerFrames([frame({ candidates: [{ content: native, finishReason: 'STOP' }] })]);
  const client = await createModelClient('gemini', { key: 'test-key' });
  const expected: TurnEvent[] = [
    { type: 'text', delta: 'Done.' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'end', native: { provider: 'gemini', message: native } },
  ];
  const events = await collectFrames(client);
  expect(events).toEqual(expected);
  const done = events.at(-1);
  if (done?.type !== 'done') throw new Error('Expected a completed turn');
  expect(await collectFrames(client, { ...streamRequest, messages: [done.native] })).toEqual(
    expected,
  );
  expect((await sent.sent()).map(({ body }) => (body as { contents: unknown }).contents)).toEqual([
    [],
    [native],
  ]);
});

it('skips empty text deltas while preserving the empty native part', async () => {
  const native = { role: 'model', parts: [{ text: '' }, { text: 'Answer' }] };
  answerFrames([frame({ candidates: [{ content: native, finishReason: 'STOP' }] })]);
  expect(await collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Answer' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'end', native: { provider: 'gemini', message: native } },
  ]);
});

it('lets adapter exceptions from tool lowering propagate unchanged', async () => {
  const cause = new Error('Broken tool declaration');
  const turn: TurnRequest = {
    ...streamRequest,
    tools: [
      {
        name: 'broken',
        description: 'Broken declaration',
        get input(): never {
          throw cause;
        },
      },
    ],
  };
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  await expect(collectFrames(client, turn)).rejects.toBe(cause);
});

it.each([
  ['', '', false],
  ['', '\n\n', true],
  [': keepalive\nevent: message\n', '\n\n', false],
  [': keepalive\r\nevent: message\r\n', '', false],
])(
  'retains finish diagnostics with SSE prefix %j and terminator %j',
  async (prefix, suffix, multiline) => {
    const payload = JSON.stringify({
      candidates: [
        { finishReason: 'MALFORMED_FUNCTION_CALL', finishMessage: 'Invalid function arguments.' },
      ],
    });
    answerFrames([
      `${prefix}data: ${multiline ? payload.replace(',"finishMessage"', ',\ndata: "finishMessage"') : payload}${suffix}`,
    ]);
    await expect(
      collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
    ).rejects.toMatchObject({
      kind: 'overloaded',
      provider: 'gemini',
      message: 'Gemini stopped with MALFORMED_FUNCTION_CALL. Invalid function arguments.',
    });
  },
);

it('ignores comment-only and event-only frames between valid Gemini events', async () => {
  answerFrames([
    ': keepalive\n\n',
    'event: message\n\n',
    frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Ready.' }] } }] }),
    ': keepalive\r\n\r\n',
    frame({ candidates: [{ finishReason: 'STOP' }] }),
  ]);
  expect(await collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Ready.' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'gemini', message: { role: 'model', parts: [{ text: 'Ready.' }] } },
    },
  ]);
});

it('sends a render PNG as inline data after every function response', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUg==';
  const log = answerFrames([
    frame({
      candidates: [
        { content: { role: 'model', parts: [{ text: 'Looks clear' }] }, finishReason: 'STOP' },
      ],
    }),
  ]);
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const results = client.toolResults([
    {
      id: 'call-render',
      name: 'render_chart',
      content: '```svg\n<svg/>\n```',
      isError: false,
      pngBase64: png,
    },
    { id: 'call-axis', name: 'axis_setTitle', content: 'Axis failed', isError: true },
  ]);
  for await (const _event of client.streamTurn(
    { ...streamRequest, messages: [results] },
    signal(),
  ));
  expect((await log.sent()).map(({ body }) => body)).toEqual([
    expect.objectContaining({
      contents: [
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                id: 'call-render',
                name: 'render_chart',
                response: { result: '```svg\n<svg/>\n```' },
              },
            },
            {
              functionResponse: {
                id: 'call-axis',
                name: 'axis_setTitle',
                response: { error: 'Axis failed' },
              },
            },
            { text: 'PNG from render_chart call call-render:' },
            { inlineData: { mimeType: 'image/png', data: png } },
          ],
        },
      ],
    }),
  ]);
});
