/** `runReply` answering unknown tools and malformed or invalid tool input with a recoverable error. */
import { describe, expect, it } from 'vitest';
import { runReply } from './loop';
import {
  call,
  done,
  expectRequests,
  history,
  native,
  REFUSAL_WARNING,
  request,
  setup,
  setupCheck,
  toolContent,
  user,
} from './loop.test-support';

describe('assistant reply loop', () => {
  it('answers an unknown tool with an error naming it', async () => {
    const s = setup([[call('x', 'no_such_tool', {}), done(1, 'toolCalls')], [done(2)]]);
    const result = await runReply(s.options);
    const toolMessage = s.client.requests[1].messages[3];
    expect(toolMessage).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'x',
            name: 'no_such_tool',
            content: expect.stringContaining('no_such_tool'),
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
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage]),
    ]);
  });

  it('allows one failure for each of two different tools', async () => {
    const s = setup([
      [call('a', 'text_set', 'bad JSON'), done(1, 'toolCalls')],
      [call('b', 'text_setAltText', 'bad JSON'), done(2, 'toolCalls')],
      [done(3)],
    ]);
    const result = await runReply(s.options);
    const first = s.client.requests[1].messages[3];
    const second = s.client.requests[2].messages[5];
    expect(first).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: expect.stringContaining('text_set'),
            isError: true,
          },
        ],
      },
    });
    expect(second).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'b',
            name: 'text_setAltText',
            content: expect.stringContaining('text_setAltText'),
            isError: true,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), first, native(2), second, native(3)],
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), first]),
      request([...history, user, native(1), first, native(2), second]),
    ]);
  });

  it.each([
    ['compute_rows', {}, '“transforms” must be an array.'],
    [
      'suggest_text',
      { field: 'title', options: [] },
      '“options” must contain one to three strings.',
    ],
  ] as const)('counts invalid %s inputs under that tool', async (name, input, message) => {
    const s = setup([
      [call('a', name, input), done(1, 'toolCalls')],
      [call('b', name, input), done(2, 'toolCalls')],
      [call('c', name, input), done(3, 'toolCalls')],
    ]);
    const result = await runReply(s.options);
    const first = s.client.requests[1].messages[3];
    expect(first).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [{ id: 'a', name, content: expect.stringContaining(message), isError: true }],
      },
    });
    expect(toolContent(first)).toEqual(expect.stringContaining(name));
    expect(result).toEqual({
      ending: {
        kind: 'failed',
        operation: name,
        message,
      },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), first]),
    ]);
  });

  it('reports and retries malformed JSON arguments under the tool name', async () => {
    const s = setup([
      [call('a', 'text_set', '{'), done(1, 'toolCalls')],
      [call('b', 'text_set', '{'), done(2, 'toolCalls')],
      [call('c', 'text_set', '{'), done(3, 'toolCalls')],
    ]);
    const result = await runReply(s.options);
    const first = s.client.requests[1].messages[3];
    expect(first).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: expect.stringContaining('text_set'),
            isError: true,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: { kind: 'failed', operation: 'text_set', message: expect.any(String) },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), first]),
    ]);
  });

  it.each(['compute_rows', 'suggest_text'] as const)(
    'ends on the second malformed JSON refusal for %s under its tool name',
    async (name) => {
      const s = setupCheck([
        [call('a', name, '{'), done(1, 'toolCalls')],
        [call('b', name, '{'), done(2, 'toolCalls')],
        [call('c', name, '{'), done(3, 'toolCalls')],
      ]);

      const result = await runReply(s.options);
      const firstResult = s.client.requests[1].messages[3];

      expect(firstResult).toEqual({
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: 'a',
              name,
              content:
                `${name} failed: Invalid JSON arguments. Send one JSON object that matches the tool's input schema.` +
                REFUSAL_WARNING,
              isError: true,
            },
          ],
        },
      });
      expect(result).toEqual({
        ending: {
          kind: 'failed',
          operation: name,
          message:
            "Invalid JSON arguments. Send one JSON object that matches the tool's input schema.",
        },
        messages: history,
        changes: [],
      });
      expect(s.events).toEqual([]);
      expect(s.client.requests).toHaveLength(2);
    },
  );

  it('prefixes unknown tool errors with the tool name and recovery guidance', async () => {
    const s = setupCheck([
      [call('x', 'no_such_tool', {}), done(1, 'toolCalls')],
      [call('y', 'no_such_tool', {}), done(2, 'toolCalls')],
      [call('z', 'no_such_tool', {}), done(3, 'toolCalls')],
    ]);

    const result = await runReply(s.options);
    const firstResult = s.client.requests[1].messages[3];

    expect(firstResult).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'x',
            name: 'no_such_tool',
            content:
              'no_such_tool failed: Unknown tool. Call one of the tools in this request.' +
              REFUSAL_WARNING,
            isError: true,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: {
        kind: 'failed',
        operation: 'no_such_tool',
        message: 'Unknown tool. Call one of the tools in this request.',
      },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expect(s.client.requests).toHaveLength(2);
  });
});

it('refuses an empty OpenData question after a malformed handoff', async () => {
  const s = setup([
    [call('one', 'revise_opendata', { question: 42 }), done(1, 'toolCalls')],
    [call('two', 'revise_opendata', { question: '   ' }), done(2, 'toolCalls')],
  ]);
  expect(await runReply({ ...s.options, mode: 'opendata-edit' })).toEqual({
    ending: {
      kind: 'failed',
      operation: 'revise_opendata',
      message: 'Call revise_opendata with a non-empty question before making any chart changes.',
    },
    messages: history,
    changes: [],
  });
});
