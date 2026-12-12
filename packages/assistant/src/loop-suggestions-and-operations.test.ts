/** `runReply` applying operation calls and emitting suggestions, with the labels, notices and snapshots the model sees back. */
import { describe, expect, it } from 'vitest';
import { runReply } from './loop';
import {
  call,
  checkUser,
  done,
  expectRequests,
  history,
  native,
  request,
  setup,
  setupCheck,
  user,
} from './loop.test-support';
import type { NativeMessage, TurnEvent, TurnRequest } from './model-client';

describe('assistant reply loop', () => {
  it('emits suggestions without changing the chart', async () => {
    const s = setup([
      [
        call('s', 'suggest_text', {
          field: 'title',
          options: ['Annual revenue', 'Revenue over time'],
        }),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const toolMessage: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [{ id: 's', name: 'suggest_text', content: expect.any(String), isError: false }],
      },
    };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), toolMessage, native(2)],
      changes: [],
    });
    expect(s.events).toEqual([
      { type: 'suggestions', field: 'title', options: ['Annual revenue', 'Revenue over time'] },
    ]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage]),
    ]);
  });

  it('applies parallel calls in order and answers both in one message', async () => {
    const s = setup([
      [
        call('a', 'text_set', { key: 'title', text: 'Annual revenue' }),
        call('b', 'text_set', { key: 'subtitle', text: 'Revenue over time' }),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const changes = [
      { operation: 'text.set', label: 'Set the title to “Annual revenue”' },
      { operation: 'text.set', label: 'Set the description to “Revenue over time”' },
    ];
    const toolMessage: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: expect.stringContaining(changes[0].label),
            isError: false,
          },
          {
            id: 'b',
            name: 'text_set',
            content: expect.stringContaining(changes[1].label),
            isError: false,
          },
        ],
      },
    };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), toolMessage, native(2)],
      changes,
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage]),
    ]);
  });

  it('stops between calls and reports only the applied change', async () => {
    const s = setup([
      [
        call('a', 'text_set', { key: 'title', text: 'Annual revenue' }),
        call('b', 'text_set', { key: 'subtitle', text: 'Revenue over time' }),
        done(1, 'toolCalls'),
      ],
    ]);
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      const result = apply(operation);
      s.controller.abort();
      return result;
    };
    const change = { operation: 'text.set', label: 'Set the title to “Annual revenue”' };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [change],
    });
    expect(s.events).toEqual([{ type: 'change', change }]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('reports every tool call outcome to onToolSettled, including the one that ends the reply', async () => {
    const invalid = { key: 'headline', text: 'x' };
    const s = setup([
      [
        call('a', 'compute_rows', {
          transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
        }),
        call('b', 'text_set', invalid),
        done(1, 'toolCalls'),
      ],
      [call('c', 'text_set', invalid), done(2, 'toolCalls')],
      [call('d', 'text_set', invalid), done(3, 'toolCalls')],
    ]);
    const settled: [string, boolean][] = [];
    s.options.onToolSettled = (name, ok) => settled.push([name, ok]);
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: {
        kind: 'failed',
        operation: 'text_set',
        message:
          '“key” must be one of title, subtitle, source, byline, footer; received "headline".',
      },
      messages: history,
      changes: [],
    });
    expect(settled).toEqual([
      ['compute_rows', true],
      ['text_set', false],
      ['text_set', false],
    ]);
  });

  it('returns the operation label and notice to the model', async () => {
    const s = setup([
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ]);
    const apply = s.options.apply;
    s.options.apply = async (operation) => {
      const outcome = await apply(operation);
      return outcome.ok ? { ...outcome, notice: 'Fields were refreshed.' } : outcome;
    };
    const label = 'Set the title to “Annual revenue”';
    const change = { operation: 'text.set', label };
    const result = await runReply(s.options);
    const toolMessage = s.client.requests[1].messages[3];
    expect(toolMessage).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [{ id: 'a', name: 'text_set', content: expect.any(String), isError: false }],
      },
    });
    const message = toolMessage.message;
    if (
      typeof message !== 'object' ||
      message === null ||
      !('results' in message) ||
      !Array.isArray(message.results)
    )
      throw new Error('Missing tool results');
    expect(message.results[0].content).toEqual(expect.stringContaining(label));
    expect(message.results[0].content).toEqual(expect.stringContaining('Fields were refreshed.'));
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), toolMessage, native(2)],
      changes: [change],
    });
    expect(s.events).toEqual([{ type: 'change', change }]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage]),
    ]);
  });

  it.each([
    ['drafting', 'text_set', { key: 'title', text: 'Revenue 999999' }],
    ['suggestion', 'suggest_text', { field: 'title', options: ['Revenue 999999'] }],
  ])('refuses an invented figure in %s before applying it', async (_kind, name, input) => {
    const s = setup([[call('a', name, input), done(1, 'toolCalls')], [done(2)]]);
    const applied: string[] = [];
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      applied.push(operation.name);
      return apply(operation);
    };
    const result = await runReply(s.options);
    const toolMessage = s.client.requests[1].messages[3];
    expect(toolMessage).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name,
            content: expect.stringContaining(
              'The figure “999999” is not supported. Use a value from the data, or compute it with compute_rows first.',
            ),
            isError: true,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), toolMessage, native(2)],
      changes: [],
    });
    expect(s.events).toEqual([]);
    expect(applied).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage]),
    ]);
  });

  it('reports an apply reference on the change event and result', async () => {
    const s = setup([
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ]);
    const apply = s.options.apply;
    s.options.apply = async (operation) => {
      const outcome = await apply(operation);
      return outcome.ok ? { ...outcome, ref: 'series:Amazon' } : outcome;
    };
    const result = await runReply(s.options);
    const message = s.client.requests[1].messages[3];
    const change = {
      operation: 'text.set',
      label: 'Set the title to “Annual revenue”',
      ref: 'series:Amazon',
    };
    expect(message).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: expect.stringContaining(change.label),
            isError: false,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), message, native(2)],
      changes: [change],
    });
    expect(s.events).toEqual([{ type: 'change', change }]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), message]),
    ]);
  });

  it('passes a snapshot of conversation messages to each turn request', async () => {
    const turns: TurnEvent[][] = [
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ];
    const s = setupCheck([]);
    const keptRequests: TurnRequest[] = [];
    let turnIndex = 0;
    s.options.client = {
      ...s.client,
      async *streamTurn(request) {
        keptRequests.push(request);
        const events = turns[turnIndex];
        turnIndex += 1;
        for (const event of events) yield event;
      },
    };

    const result = await runReply(s.options);
    const toolMessage: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: 'Set the title to “Annual revenue”',
            isError: false,
          },
        ],
      },
    };

    expect(keptRequests).toHaveLength(2);
    expect(keptRequests[0].messages).toEqual([...history, checkUser]);
    expect(keptRequests[1].messages).toEqual([...history, checkUser, native(1), toolMessage]);
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, checkUser, native(1), toolMessage, native(2)],
      changes: [{ operation: 'text.set', label: 'Set the title to “Annual revenue”' }],
    });
  });
});
