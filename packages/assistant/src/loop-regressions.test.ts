import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperations } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import { type ReplyEvent, type ReplyOptions, runReply } from './loop';
import type { NativeMessage, TurnEvent, TurnRequest } from './model-client';

const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

const history: NativeMessage[] = [
  { provider: 'openai', message: { role: 'assistant', content: 'Earlier' } },
];

const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});

const done = (
  turn: number,
  stop: 'end' | 'toolCalls' | 'maxTokens' | 'refusal' = 'end',
): TurnEvent => ({ type: 'done', stop, native: native(turn) });

const call = (id: string, name: string, input: unknown): TurnEvent => ({
  type: 'toolCall',
  id,
  name,
  input,
});

const user: NativeMessage = {
  provider: 'openai',
  message: { role: 'user', content: 'Check the chart' },
};

function setup(turns: readonly (readonly TurnEvent[])[]) {
  const client = scriptedClient(turns);
  let project = parseProject(
    readFileSync(
      new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
      'utf8',
    ),
  );
  const events: ReplyEvent[] = [];
  const controller = new AbortController();
  const options: ReplyOptions = {
    client,
    model: 'test-model',
    system: 'System',
    messages: history,
    request: 'Check the chart',
    tools: assistantTools(),
    project: () => project,
    apply: (operation) => {
      const result = applyOperations(project, [operation], { newId: () => 'new-id', now: () => 0 });
      if (!result.ok) return { ok: false, message: result.message };
      project = result.project;
      return {
        ok: true,
        label: result.label,
        ...(result.notice === undefined ? {} : { notice: result.notice }),
      };
    },
    sendRows: true,
    signal: controller.signal,
    onEvent: (event) => events.push(event),
  };
  return { client, options, events, controller };
}

describe('assistant reply loop regressions', () => {
  it('finishes after a compute filter refusal teaches the comparison key', async () => {
    const s = setup([
      [
        call('bad', 'compute_rows', {
          transforms: [{ filter: { field: 'revenue', comparison: 'gte', value: 600 } }],
          columns: ['company', 'revenue'],
        }),
        done(1, 'toolCalls'),
      ],
      [
        call('fixed', 'compute_rows', {
          transforms: [{ filter: { field: 'revenue', gte: 600 } }],
          columns: ['company', 'revenue'],
        }),
        done(2, 'toolCalls'),
      ],
      [done(3)],
    ]);
    const before = structuredClone(s.options.project());
    const refusal: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'bad',
            name: 'compute_rows',
            content:
              'compute_rows failed: “transforms[0].filter” has no test: it has field, comparison, value. Put the comparison in the key, as in {"field":"revenue","gte":600}, using one of equal, lt, lte, gt, gte, range, oneOf or valid, or combine filters with and, or, not. A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.',
            isError: true,
          },
        ],
      },
    };
    const computed: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'fixed',
            name: 'compute_rows',
            content: JSON.stringify({
              columns: ['company', 'revenue'],
              rows: [{ company: 'Amazon', revenue: 638 }],
              totalRows: 1,
              truncated: false,
            }),
            isError: false,
          },
        ],
      },
    };

    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), refusal, native(2), computed, native(3)],
      changes: [],
    });
    expect(s.client.requests.map(({ messages }) => messages)).toEqual([
      [...history, user],
      [...history, user, native(1), refusal],
      [...history, user, native(1), refusal, native(2), computed],
    ]);
    expect(s.events).toEqual([]);
    expect(s.options.project()).toEqual(before);
  });

  it('allows suggest_text to cite figures from every compute_rows result in the same reply', async () => {
    const allTotal = {
      transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
    };
    const metaTotal = {
      transforms: [
        { filter: { field: 'company', equal: 'Meta' } },
        { aggregate: [{ op: 'sum', field: 'revenue', as: 'metaTotal' }], groupby: [] },
      ],
    };
    const optionsList = ['Combined revenue reached $8,372B', 'Meta totaled $691B'];
    const s = setup([
      [call('c1', 'compute_rows', allTotal), done(1, 'toolCalls')],
      [call('c2', 'compute_rows', metaTotal), done(2, 'toolCalls')],
      [call('s1', 'suggest_text', { field: 'title', options: optionsList }), done(3, 'toolCalls')],
      [done(4)],
    ]);

    const result = await runReply(s.options);
    const firstCompute = s.client.requests[1].messages[3];
    const secondCompute = s.client.requests[2].messages[5];
    const suggested = s.client.requests[3].messages[7];

    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [
        ...history,
        user,
        native(1),
        firstCompute,
        native(2),
        secondCompute,
        native(3),
        suggested,
        native(4),
      ],
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'suggestions', field: 'title', options: optionsList }]);
    expect(suggested).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 's1',
            name: 'suggest_text',
            content: 'Suggestions shown to the author.',
            isError: false,
          },
        ],
      },
    });
  });

  it('ends failed on repeated refusal messages within one turn', async () => {
    const invalid = { key: 'headline', text: 'x' };
    const s = setup([
      [
        call('a', 'text_set', invalid),
        call('b', 'text_set', invalid),
        call('c', 'text_set', invalid),
        call('d', 'text_set', { key: 'title', text: 'Should not apply' }),
        done(1, 'toolCalls'),
      ],
    ]);
    const applied: string[] = [];
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      applied.push(operation.name);
      return apply(operation);
    };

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
    expect(applied).toEqual(['text.set', 'text.set']);
    expect(s.events).toEqual([]);
    expect(s.client.requests).toHaveLength(1);
  });

  it('treats an asynchronous AbortError from the client as stopped when the signal is aborted', async () => {
    const s = setup([]);
    s.options.client = {
      ...s.client,
      async *streamTurn(_request, signal) {
        yield { type: 'text', delta: 'Starting' };
        s.controller.abort();
        if (signal.aborted) {
          throw new DOMException('Aborted mid-stream', 'AbortError');
        }
      },
    };

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'text', delta: 'Starting' }]);
  });

  it('stops instead of hitting turn limit when aborted during the sixth turn call', async () => {
    const titles = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
    const turns = titles.map((text, index) => [
      call(String(index), 'text_set', { key: 'title', text }),
      done(index + 1, 'toolCalls'),
    ]);
    const s = setup(turns);
    let count = 0;
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      const outcome = apply(operation);
      count += 1;
      if (count === 6) s.controller.abort();
      return outcome;
    };

    const changes = titles.map((text) => ({
      operation: 'text.set',
      label: `Set the title to “${text}”`,
    }));

    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes,
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expect(s.client.requests).toHaveLength(6);
  });

  it('rejects when a client stream ends without a done event', async () => {
    const s = setup([]);
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield { type: 'text', delta: 'Incomplete' };
      },
    };

    await expect(runReply(s.options)).rejects.toThrow('Model stream ended without a done event.');
    expect(s.events).toEqual([{ type: 'text', delta: 'Incomplete' }]);
  });

  it.each([
    'compute_rows',
    'suggest_text',
  ] as const)('ends on the second malformed JSON refusal for %s under its tool name', async (name) => {
    const s = setup([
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
  });

  it('passes a snapshot of conversation messages to each turn request', async () => {
    const turns: TurnEvent[][] = [
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ];
    const s = setup([]);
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
    expect(keptRequests[0].messages).toEqual([...history, user]);
    expect(keptRequests[1].messages).toEqual([...history, user, native(1), toolMessage]);
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), toolMessage, native(2)],
      changes: [{ operation: 'text.set', label: 'Set the title to “Annual revenue”' }],
    });
  });

  it('treats a custom abort reason thrown from signal.reason as stopped', async () => {
    const s = setup([]);
    const reason = new Error('Manual edit interrupted reply');
    s.options.client = {
      ...s.client,
      async *streamTurn(_request, signal) {
        yield { type: 'text', delta: 'Starting' };
        s.controller.abort(reason);
        signal.throwIfAborted();
      },
    };

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'text', delta: 'Starting' }]);
  });

  it('prefixes unknown tool errors with the tool name and recovery guidance', async () => {
    const s = setup([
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

  it('omits costUsd from usage events when the client does not report a cost', async () => {
    const s = setup([[{ type: 'usage', inputTokens: 12, outputTokens: 5 }, done(1)]]);

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1)],
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'usage', inputTokens: 12, outputTokens: 5 }]);
    expect('costUsd' in s.events[0]).toBe(false);
  });
});
