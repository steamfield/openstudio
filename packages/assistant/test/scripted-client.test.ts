import { describe, expect, it } from 'vitest';
import type { TurnEvent, TurnRequest } from '../src/model-client';
import { scriptedClient } from './scripted-client';

function makeRequest(model: string, messages: TurnRequest['messages']): TurnRequest {
  return {
    model,
    system: 'System instructions',
    messages,
    tools: [],
    maxTokens: 1024,
  };
}

describe('scriptedClient', () => {
  it('yields scripted turns in order, builds plain native messages and records every TurnRequest', async () => {
    const turn1: TurnEvent[] = [
      {
        type: 'toolCall',
        id: 'call-1',
        name: 'text_set',
        input: { field: 'title', value: 'Sales' },
      },
      { type: 'usage', inputTokens: 100, outputTokens: 20 },
      {
        type: 'done',
        stop: 'toolCalls',
        native: { provider: 'anthropic', message: { role: 'assistant', turn: 1 } },
      },
    ];
    const turn2: TurnEvent[] = [
      { type: 'text', delta: 'Updated ' },
      { type: 'text', delta: 'the title.' },
      { type: 'usage', inputTokens: 140, outputTokens: 8, costUsd: 0.0012 },
      {
        type: 'done',
        stop: 'end',
        native: { provider: 'anthropic', message: { role: 'assistant', turn: 2 } },
      },
    ];

    const client = scriptedClient([turn1, turn2], 'anthropic');
    expect(client.provider).toBe('anthropic');

    const userMsg = client.userMessage('Set title to Sales');
    expect(userMsg).toEqual({
      provider: 'anthropic',
      message: { role: 'user', content: 'Set title to Sales' },
    });

    const controller = new AbortController();
    const firstEvents: TurnEvent[] = [];
    const req1 = makeRequest('claude-sonnet-5-5', [userMsg]);
    for await (const event of client.streamTurn(req1, controller.signal)) {
      firstEvents.push(event);
    }
    expect(firstEvents).toEqual(turn1);

    const resultsMsg = client.toolResults([
      { id: 'call-1', name: 'text_set', content: 'Title: Sales', isError: false },
    ]);
    expect(resultsMsg).toEqual({
      provider: 'anthropic',
      message: {
        role: 'tool',
        results: [{ id: 'call-1', name: 'text_set', content: 'Title: Sales', isError: false }],
      },
    });

    const secondEvents: TurnEvent[] = [];
    const done1 = turn1[2];
    if (done1.type !== 'done') throw new Error('expected done event');
    const req2 = makeRequest('claude-sonnet-5-5', [userMsg, done1.native, resultsMsg]);
    for await (const event of client.streamTurn(req2, controller.signal)) {
      secondEvents.push(event);
    }
    expect(secondEvents).toEqual(turn2);
    expect(client.requests).toEqual([req1, req2]);
  });

  it('rejects when called beyond the scripted turn count', async () => {
    const client = scriptedClient([
      [
        {
          type: 'done',
          stop: 'end',
          native: { provider: 'openai', message: { role: 'assistant', content: 'ok' } },
        },
      ],
    ]);
    const signal = new AbortController().signal;
    const req = makeRequest('gpt-6.1-sol', [client.userMessage('Hello')]);

    const first: TurnEvent[] = [];
    for await (const event of client.streamTurn(req, signal)) first.push(event);
    expect(first).toHaveLength(1);

    await expect(async () => {
      for await (const _event of client.streamTurn(req, signal)) {
        // should throw before yielding
      }
    }).rejects.toThrow(/1 turn/);
  });

  it('aborts immediately when the signal is already aborted before streaming', async () => {
    const client = scriptedClient([
      [
        { type: 'text', delta: 'Should not arrive' },
        {
          type: 'done',
          stop: 'end',
          native: { provider: 'openai', message: { role: 'assistant', content: '' } },
        },
      ],
    ]);
    const controller = new AbortController();
    controller.abort();

    const received: TurnEvent[] = [];
    const error = await (async () => {
      for await (const event of client.streamTurn(
        makeRequest('gpt-6.1-sol', [client.userMessage('Hi')]),
        controller.signal,
      )) {
        received.push(event);
      }
    })().catch((caught: unknown) => caught);

    expect(received).toEqual([]);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('AbortError');
    await expect(client.checkKey(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(client.listModels(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('stops yielding between events when aborted mid-turn', async () => {
    const client = scriptedClient([
      [
        { type: 'text', delta: 'First ' },
        { type: 'text', delta: 'second ' },
        { type: 'text', delta: 'third' },
        {
          type: 'done',
          stop: 'end',
          native: {
            provider: 'openai',
            message: { role: 'assistant', content: 'First second third' },
          },
        },
      ],
    ]);
    const controller = new AbortController();
    const received: TurnEvent[] = [];

    const error = await (async () => {
      for await (const event of client.streamTurn(
        makeRequest('gpt-6.1-sol', [client.userMessage('Write a sentence')]),
        controller.signal,
      )) {
        received.push(event);
        if (received.length === 1) controller.abort();
      }
    })().catch((caught: unknown) => caught);

    expect(received).toEqual([{ type: 'text', delta: 'First ' }]);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('AbortError');
  });
});
