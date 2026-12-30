/** OpenAI chat adapter assembling streamed tool calls: indexes, ids, argument fragments and parallel calls. */
import { describe, expect, it } from 'vitest';
import { sseResponse } from '../../test/sse';
import { ProviderError, type TurnEvent } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { expectTurn } from './adapter.test-support';
import { createOpenAIChatClient } from './openai-chat';
import {
  answerFrames,
  answerOpenAi,
  call,
  collect,
  collectFrames,
  completedCalls,
  consume,
  fixture,
  frame,
  request,
  signal,
  streamRequest,
  terminal,
  totals,
} from './openai-chat.test-support';

describe('OpenAI-compatible streamed messages', () => {
  const parallel = [
    {
      id: 'call_redacted_1',
      type: 'function',
      function: { name: 'text_set', arguments: '{"field":"title","value":"Quarterly Revenue"}' },
    },
    {
      id: 'call_redacted_2',
      type: 'function',
      function: { name: 'axis_setTitle', arguments: '{"axis":"y","title":"USD (millions)"}' },
    },
  ];
  const calls = [
    {
      type: 'toolCall',
      id: 'call_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: 'call_redacted_2',
      name: 'axis_setTitle',
      input: { axis: 'y', title: 'USD (millions)' },
    },
  ];
  const usage = { type: 'usage', inputTokens: 145, outputTokens: 42 };
  it.each(['two-parallel-calls.json', 'acceptance-malformed-line.json'])(
    'assembles parallel calls despite split arguments or malformed lines: %s',
    async (name) => {
      fixture(`openai/${name}`);
      expectTurn(
        await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
      ).toEqual([
        ...calls,
        usage,
        {
          type: 'done',
          stop: 'toolCalls',
          native: {
            provider: 'openai',
            message: { role: 'assistant', content: null, tool_calls: parallel },
          },
        },
      ]);
    },
  );

  it('returns unparsable streamed arguments as the raw string', async () => {
    fixture('openai/acceptance-invalid-arguments.json');
    expectTurn(
      await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
    ).toEqual([
      { ...calls[0], input: '{bad' },
      calls[1],
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'openai',
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              { ...parallel[0], function: { name: 'text_set', arguments: '{bad' } },
              parallel[1],
            ],
          },
        },
      },
    ]);
  });
});

it('answers parallel OpenAI calls with ordered tool messages including an error result', async () => {
  const replay = fixture('openai/acceptance-parallel-roundtrip.json');
  const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
  const first = await collect(client, signal());
  const done = first.at(-1);
  if (done?.type !== 'done') throw new Error('Expected completed turn');
  const native = {
    role: 'assistant',
    content: null,
    tool_calls: [
      {
        id: 'call_redacted_1',
        type: 'function',
        function: { name: 'text_set', arguments: '{"field":"title","value":"Quarterly Revenue"}' },
      },
      {
        id: 'call_redacted_2',
        type: 'function',
        function: { name: 'axis_setTitle', arguments: '{"axis":"y","title":"USD (millions)"}' },
      },
    ],
  };
  expectTurn(first).toEqual([
    {
      type: 'toolCall',
      id: 'call_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: 'call_redacted_2',
      name: 'axis_setTitle',
      input: { axis: 'y', title: 'USD (millions)' },
    },
    { type: 'usage', inputTokens: 145, outputTokens: 42 },
    { type: 'done', stop: 'toolCalls', native: { provider: 'openai', message: native } },
  ]);
  const results = client.toolResults([
    { id: 'call_redacted_1', name: 'text_set', content: 'Title set', isError: false },
    { id: 'call_redacted_2', name: 'axis_setTitle', content: 'Axis failed', isError: true },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request(), messages: [done.native, results] },
    signal(),
  ))
    events.push(event);
  const content = 'Revenue increased steadily across all four quarters, led by';
  expectTurn(events).toEqual([
    { type: 'text', delta: content },
    { type: 'usage', inputTokens: 52, outputTokens: 16 },
    {
      type: 'done',
      stop: 'maxTokens',
      native: { provider: 'openai', message: { role: 'assistant', content } },
    },
  ]);
  expect((await replay.sent())[1].body).toMatchObject({
    messages: [
      { role: 'system', content: 'System instructions' },
      native,
      { role: 'tool', tool_call_id: 'call_redacted_1', content: 'Title set' },
      { role: 'tool', tool_call_id: 'call_redacted_2', content: 'Axis failed' },
    ],
  });
});

it('rejects an incomplete tool call with a network error', async () => {
  const turn = collectFrames([
    frame({ tool_calls: [{ index: 0, id: 'call-1', type: 'function' }] }, 'tool_calls'),
    'data: [DONE]\n\n',
  ]);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    message: 'The provider stream returned an incomplete tool call.',
  });
});

it('replaces a repeated full function name while appending argument fragments', async () => {
  const { index: _index, ...nativeCall } = call;
  await expect(
    collectFrames([
      frame({
        tool_calls: [{ ...call, function: { name: 'text_set', arguments: '{"field":"title",' } }],
      }),
      frame(
        {
          tool_calls: [
            {
              index: 0,
              type: 'function',
              function: { name: 'text_set', arguments: '"value":"Sales"}' },
            },
          ],
        },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [nativeCall],
      [{ id: 'call-1', name: 'text_set', input: { field: 'title', value: 'Sales' } }],
    ),
  );
});

it('keeps complete parallel calls without indexes separate by their ids', async () => {
  const first = { id: 'one', type: 'function', function: { name: 'first', arguments: '{}' } };
  const second = { id: 'two', type: 'function', function: { name: 'second', arguments: '{}' } };
  await expect(
    collectFrames([
      frame({ tool_calls: [first] }),
      frame({ tool_calls: [second] }, 'tool_calls'),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [first, second],
      [
        { id: 'one', name: 'first', input: {} },
        { id: 'two', name: 'second', input: {} },
      ],
    ),
  );
});

it('merges an unindexed argument continuation into the last call when no id arrives', async () => {
  const first = { id: 'one', type: 'function', function: { name: 'first', arguments: '{}' } };
  const second = {
    id: 'two',
    type: 'function',
    function: { name: 'second', arguments: '{"value":' },
  };
  await expect(
    collectFrames([
      frame({ tool_calls: [first, second] }),
      frame({ tool_calls: [{ function: { arguments: '1}' } }] }, 'tool_calls'),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [first, { ...second, function: { name: 'second', arguments: '{"value":1}' } }],
      [
        { id: 'one', name: 'first', input: {} },
        { id: 'two', name: 'second', input: { value: 1 } },
      ],
    ),
  );
});

it('writes a missing call id into the native message and matching tool result', async () => {
  const nativeCall = {
    id: 'call_7',
    type: 'function',
    function: { name: 'first', arguments: '{}' },
  };
  let answered = 0;
  const log = answerOpenAi(({ request }) => {
    answered += 1;
    return sseResponse(
      answered === 1
        ? [
            frame(
              { tool_calls: [{ index: 7, type: 'function', function: nativeCall.function }] },
              'tool_calls',
            ),
            terminal,
          ]
        : [frame({ content: 'Done' }, 'stop'), terminal],
      200,
      request.signal,
    );
  });
  const client = await createModelClient('openai', { key: 'test-key' });
  const first = await consume(client);
  expect(first).toEqual(completedCalls([nativeCall], [{ id: 'call_7', name: 'first', input: {} }]));
  const done = first.at(-1);
  if (done?.type !== 'done') throw new Error('Expected completed turn');
  await expect(
    consume(client, {
      ...streamRequest,
      messages: [
        done.native,
        client.toolResults([{ id: 'call_7', name: 'first', content: 'OK', isError: false }]),
      ],
    }),
  ).resolves.toEqual([
    { type: 'text', delta: 'Done' },
    totals,
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'openai', message: { role: 'assistant', content: 'Done' } },
    },
  ]);
  expect((await log.sent()).map(({ body }) => body)).toEqual([
    {
      model: 'test-model',
      messages: [{ role: 'system', content: 'System' }],
      tools: [],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 4096,
    },
    {
      model: 'test-model',
      messages: [
        { role: 'system', content: 'System' },
        done.native.message,
        { role: 'tool', tool_call_id: 'call_7', content: 'OK' },
      ],
      tools: [],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 4096,
    },
  ]);
});

it('keeps call identity when continuations send empty id, name, type and role', async () => {
  await expect(
    collectFrames([
      frame({
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: 'one',
            type: 'function',
            function: { name: 'first', arguments: '{"key":' },
          },
        ],
      }),
      frame(
        {
          role: '',
          tool_calls: [
            { index: 0, id: '', type: '', function: { name: '', arguments: '"title"}' } },
          ],
        },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [{ id: 'one', type: 'function', function: { name: 'first', arguments: '{"key":"title"}' } }],
      [{ id: 'one', name: 'first', input: { key: 'title' } }],
    ),
  );
});

it.each([undefined, '', '   '])(
  'keeps idless parallel calls separate with unique fallback ids (%j)',
  async (id) => {
    const first = {
      ...(id === undefined ? {} : { id }),
      type: 'function',
      function: { name: 'first', arguments: '{}' },
    };
    const second = {
      ...(id === undefined ? {} : { id }),
      type: 'function',
      function: { name: 'second', arguments: '{}' },
    };
    await expect(
      collectFrames([frame({ tool_calls: [first, second] }, 'tool_calls'), terminal]),
    ).resolves.toEqual(
      completedCalls(
        [
          { ...first, id: 'call_0' },
          { ...second, id: 'call_1' },
        ],
        [
          { id: 'call_0', name: 'first', input: {} },
          { id: 'call_1', name: 'second', input: {} },
        ],
      ),
    );
  },
);

it.each(['x', undefined])(
  'joins repeated-name continuations when the first fragment has id %j',
  async (id) => {
    const resolved = id ?? 'call_0';
    await expect(
      collectFrames([
        frame({
          tool_calls: [
            {
              ...(id ? { id } : {}),
              type: 'function',
              function: { name: 'first', arguments: '{"a":' },
            },
          ],
        }),
        frame({ tool_calls: [{ function: { name: 'first', arguments: '1}' } }] }, 'tool_calls'),
        terminal,
      ]),
    ).resolves.toEqual(
      completedCalls(
        [{ id: resolved, type: 'function', function: { name: 'first', arguments: '{"a":1}' } }],
        [{ id: resolved, name: 'first', input: { a: 1 } }],
      ),
    );
  },
);

it('keeps complete idless calls to the same tool separate', async () => {
  await expect(
    collectFrames([
      frame(
        {
          tool_calls: [
            { function: { name: 'first', arguments: '{"a":1}' } },
            { function: { name: 'first', arguments: '{"a":2}' } },
          ],
        },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [
        { id: 'call_0', function: { name: 'first', arguments: '{"a":1}' } },
        { id: 'call_1', function: { name: 'first', arguments: '{"a":2}' } },
      ],
      [
        { id: 'call_0', name: 'first', input: { a: 1 } },
        { id: 'call_1', name: 'first', input: { a: 2 } },
      ],
    ),
  );
});

describe('render results with a PNG', () => {
  const png = 'iVBORw0KGgoAAAANSUhEUg==';
  const results = [
    { id: 'call-edit', name: 'text_set', content: 'Set the title', isError: false },
    {
      id: 'call-render',
      name: 'render_chart',
      content: '```svg\n<svg/>\n```',
      isError: false,
      pngBase64: png,
    },
    { id: 'call-axis', name: 'axis_setTitle', content: 'Axis failed', isError: true },
  ];

  it.each([
    ['openai', undefined],
    ['openrouter', undefined],
    ['custom', 'https://models.assistant.test/v1'],
  ] as const)(
    '%s sends each tool message in order, then the PNG as a user image',
    async (provider, baseUrl) => {
      const log = answerFrames(
        [frame({ role: 'assistant', content: 'Looks clear' }), frame({}, 'stop'), terminal],
        baseUrl ?? PROVIDERS[provider].baseUrl,
      );
      const client = await createModelClient(provider, { key: 'test-key', baseUrl });
      await consume(client, { ...streamRequest, messages: [client.toolResults(results)] });
      expect((await log.sent()).map(({ body }) => body)).toEqual([
        expect.objectContaining({
          messages: [
            { role: 'system', content: 'System' },
            { role: 'tool', tool_call_id: 'call-edit', content: 'Set the title' },
            { role: 'tool', tool_call_id: 'call-render', content: '```svg\n<svg/>\n```' },
            { role: 'tool', tool_call_id: 'call-axis', content: 'Axis failed' },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'PNG from render_chart call call-render:' },
                { type: 'image_url', image_url: { url: `data:image/png;base64,${png}` } },
              ],
            },
          ],
        }),
      ]);
    },
  );
});

it('keeps split tool tags out of streamed text and history without touching SQL', async () => {
  const sql = "SELECT date FROM rates WHERE date >= '2019-01-01' AND date <= '2021-12-31'";
  const tool = {
    id: 'preview',
    type: 'function',
    function: { name: 'preview_query', arguments: JSON.stringify({ sql }) },
  };
  const events = await collectFrames(
    [
      frame({ content: 'Checking <function_calls /' }),
      frame({ content: '><｜DS' }),
      frame({ content: 'ML｜function_calls><invoke name="preview_query"><para' }),
      frame({ content: 'meter name="sql"></parameter></inv' }),
      frame({ content: 'oke></｜DSML｜invoke></function_calls>date <' }),
      frame({ content: '= today. <inv' }),
      frame({ content: 'oked> <b>OK</b> 2 < 3 <par' }),
      frame({ tool_calls: [tool] }, 'tool_calls'),
      terminal,
    ],
    'openrouter',
  );
  expect(events).toEqual([
    { type: 'text', delta: 'Checking ' },
    { type: 'text', delta: 'date ' },
    { type: 'text', delta: '<= today. ' },
    { type: 'text', delta: '<invoked> <b>OK</b> 2 < 3 ' },
    { type: 'text', delta: '<par' },
    { type: 'toolCall', id: 'preview', name: 'preview_query', input: { sql } },
    totals,
    {
      type: 'done',
      stop: 'toolCalls',
      native: {
        provider: 'openrouter',
        message: {
          role: 'assistant',
          content: 'Checking date <= today. <invoked> <b>OK</b> 2 < 3 <par',
          tool_calls: [tool],
        },
      },
    },
  ]);
});

it('ends a flood of tool tags before waiting for the provider to finish', async () => {
  const frames = Array.from({ length: 20 }, () =>
    frame({ content: '</｜DSML｜invoke>\n</parameter>\n', tool_calls: [] }),
  );
  await expect(collectFrames(frames, 'openrouter')).rejects.toMatchObject({
    kind: 'network',
    provider: 'openrouter',
    message: 'The provider kept sending tool markup without a tool call.',
  });
});

it('keeps comparisons with tool-like names and releases split attributes in order', async () => {
  const events = await collectFrames([
    frame({ content: '<invoke na' }),
    frame({ content: 'me="check">if (x<parameter && y>0) ' }),
    frame({ content: 'return x;</invoke>' }, 'stop'),
    terminal,
  ]);
  expect(events).toEqual([
    { type: 'text', delta: 'if (x<parameter && y>0) ' },
    { type: 'text', delta: 'return x;' },
    totals,
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'openai',
        message: { role: 'assistant', content: 'if (x<parameter && y>0) return x;' },
      },
    },
  ]);
});
