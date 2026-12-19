/** OpenAI chat adapter replaying recorded provider streams. */
import { assistantTools } from '@openstudio/core/assistant/tools';
import { expect, it } from 'vitest';
import type { TurnEvent, TurnRequest } from '../model-client';
import { PROVIDERS } from '../providers';
import { lowerTools } from '../schema-lowering';
import { expectTurn } from './adapter.test-support';
import { createOpenAIChatClient } from './openai-chat';
import { collect, fixture, request, signal } from './openai-chat.test-support';

it.each(['sdk-kimi-k3.1-pro-reasoning.json', 'acceptance-comment.json'])(
  'merges and resends OpenRouter reasoning while skipping comments: %s',
  async (name) => {
    const replay = fixture(`openrouter/${name}`);
    const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
    const user = client.userMessage('Set the title');
    const firstRequest: TurnRequest = {
      model: 'moonshotai/kimi-k3.1-pro',
      system: 'System instructions',
      messages: [user],
      tools: assistantTools().filter((tool) => tool.name === 'text_set'),
      maxTokens: 4096,
    };
    const first: TurnEvent[] = [];
    for await (const event of client.streamTurn(firstRequest, signal())) first.push(event);
    const reasoning =
      'I need respond to user exact tool call once set_title title Provider spike. Then after tool result confirm title in one sentence. No other tools. Kimi should call set_title exactly once now.';
    const native = {
      provider: 'openrouter',
      message: {
        role: 'assistant',
        content: '',
        reasoning,
        reasoning_details: [
          { type: 'reasoning.text', text: reasoning, format: 'unknown', index: 0 },
        ],
        tool_calls: [
          {
            id: 'redacted-id-2',
            type: 'function',
            function: { name: 'set_title', arguments: '{"title":"Provider spike"}' },
          },
        ],
      },
    };
    expectTurn(first).toEqual([
      {
        type: 'toolCall',
        id: 'redacted-id-2',
        name: 'set_title',
        input: { title: 'Provider spike' },
      },
      { type: 'usage', inputTokens: 199, outputTokens: 89, costUsd: 0.00086296 },
      { type: 'done', stop: 'toolCalls', native },
    ]);
    const done = first.at(-1);
    if (done?.type !== 'done') throw new Error('Expected the terminal event');
    const results = client.toolResults([
      { id: 'redacted-id-2', name: 'set_title', content: 'Title set', isError: false },
    ]);
    const second: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...firstRequest, messages: [user, done.native, results] },
      signal(),
    ))
      second.push(event);
    const secondReasoning =
      'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.';
    expectTurn(second).toEqual([
      { type: 'text', delta: 'The title has been set' },
      { type: 'text', delta: ' to “Provider spike.”' },
      { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.00112 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'openrouter',
          message: {
            role: 'assistant',
            content: 'The title has been set to “Provider spike.”',
            reasoning: secondReasoning,
            reasoning_details: [
              { type: 'reasoning.text', text: secondReasoning, format: 'unknown', index: 0 },
            ],
          },
        },
      },
    ]);
    expect(
      (await replay.sent()).map(({ url, method, body }) => {
        if (!body || typeof body !== 'object') throw new Error('Expected request body');
        const entries = Object.fromEntries(Object.entries(body));
        return {
          url,
          method,
          body: {
            model: entries.model,
            messages: entries.messages,
            stream: entries.stream,
            tools: entries.tools,
            maxTokens: entries.max_completion_tokens ?? entries.max_tokens,
          },
        };
      }),
    ).toEqual([
      {
        url: 'https://openrouter.ai/api/v1/chat/completions',
        method: 'POST',
        body: {
          model: firstRequest.model,
          messages: [{ role: 'system', content: firstRequest.system }, user.message],
          stream: true,
          tools: lowerTools(firstRequest.tools, 'openai').tools.map(
            ({ name, description, input }) => ({
              type: 'function',
              function: { name, description, parameters: input },
            }),
          ),
          maxTokens: 4096,
        },
      },
      {
        url: 'https://openrouter.ai/api/v1/chat/completions',
        method: 'POST',
        body: {
          model: firstRequest.model,
          messages: [
            { role: 'system', content: firstRequest.system },
            user.message,
            native.message,
            { role: 'tool', tool_call_id: 'redacted-id-2', content: 'Title set' },
          ],
          stream: true,
          tools: lowerTools(firstRequest.tools, 'openai').tools.map(
            ({ name, description, input }) => ({
              type: 'function',
              function: { name, description, parameters: input },
            }),
          ),
          maxTokens: 4096,
        },
      },
    ]);
    expect(
      (await replay.sent()).map(({ headers }) =>
        Object.entries(headers).filter(([, value]) => value.includes('test-key')),
      ),
    ).toEqual([[['authorization', 'Bearer test-key']], [['authorization', 'Bearer test-key']]]);
    expect(
      (await replay.sent()).map(({ url, headers }) => ({
        url: new URL(url).search,
        authorization: headers.authorization,
      })),
    ).toEqual([
      { url: '', authorization: 'Bearer test-key' },
      { url: '', authorization: 'Bearer test-key' },
    ]);
  },
);

it('retains signed and encrypted OpenRouter reasoning on the next request', async () => {
  const replay = fixture('openrouter/acceptance-reasoning-signed-encrypted.json');
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  const first = await collect(client, signal());
  const native = {
    role: 'assistant',
    content: null,
    reasoning_details: [
      {
        type: 'reasoning.text',
        index: 0,
        text: 'First second',
        format: 'unknown',
        signature: 'signed',
      },
      { type: 'reasoning.encrypted', index: 1, data: 'encrypted', format: 'unknown' },
    ],
    tool_calls: [
      {
        id: 'call-1',
        type: 'function',
        function: { name: 'text_set', arguments: '{"field":"title","value":"Sales"}' },
      },
    ],
  };
  expectTurn(first).toEqual([
    { type: 'toolCall', id: 'call-1', name: 'text_set', input: { field: 'title', value: 'Sales' } },
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    { type: 'done', stop: 'toolCalls', native: { provider: 'openrouter', message: native } },
  ]);
  const results = client.toolResults([
    { id: 'call-1', name: 'text_set', content: 'Title set', isError: false },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request(), messages: [{ provider: 'openrouter', message: native }, results] },
    signal(),
  ))
    events.push(event);
  const reasoning =
    'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.';
  expectTurn(events).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.00112 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'openrouter',
        message: {
          role: 'assistant',
          content: 'The title has been set to “Provider spike.”',
          reasoning,
          reasoning_details: [
            { type: 'reasoning.text', text: reasoning, format: 'unknown', index: 0 },
          ],
        },
      },
    },
  ]);
  expect((await replay.sent())[1].body).toMatchObject({
    messages: [
      { role: 'system', content: 'System instructions' },
      native,
      { role: 'tool', tool_call_id: 'call-1', content: 'Title set' },
    ],
  });
});
