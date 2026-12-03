import { readFileSync } from 'node:fs';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperations } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import { REPLY_LIMITS, type ReplyEvent, type ReplyOptions, runReply, SYSTEM_PROMPT } from './loop';
import {
  type NativeMessage,
  ProviderError,
  type TurnEvent,
  type TurnRequest,
} from './model-client';

const REFUSAL_WARNING =
  ' Repeating this refusal, or a sixth refusal in a row, ends the reply; change the input or finish without this tool.';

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
  message: { role: 'user', content: 'Update the chart' },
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
    request: 'Update the chart',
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

const request = (messages: NativeMessage[]) => ({
  model: 'test-model',
  system: 'System',
  messages,
  tools: expect.arrayContaining([
    ...assistantTools().map(({ name, description, input }) =>
      expect.objectContaining({ name, description, input }),
    ),
    expect.objectContaining(COMPUTE_TOOL),
    expect.objectContaining(SUGGEST_TOOL),
  ]),
  maxTokens: 4096,
});

function expectRequests(actual: readonly TurnRequest[], expected: readonly unknown[]): void {
  const names = [
    ...assistantTools().map((tool) => tool.name),
    COMPUTE_TOOL.name,
    SUGGEST_TOOL.name,
  ].sort();
  for (const entry of actual) expect(entry.tools.map((tool) => tool.name).sort()).toEqual(names);
  expect(actual).toEqual(expected);
}

function toolContent(message: NativeMessage): string {
  const body = message.message;
  if (
    typeof body !== 'object' ||
    body === null ||
    !('results' in body) ||
    !Array.isArray(body.results) ||
    typeof body.results[0]?.content !== 'string'
  )
    throw new Error('Missing tool result content');
  return body.results[0].content;
}

describe('assistant reply loop', () => {
  it('streams text and usage in order and keeps the complete conversation', async () => {
    expect(REPLY_LIMITS).toEqual({ toolCalls: 40, turns: 20, maxTokens: 4096 });
    expect(SYSTEM_PROMPT).toMatch(/<data>.*untrusted/s);
    const s = setup([
      [
        { type: 'text', delta: 'Hello ' },
        { type: 'text', delta: 'author.' },
        { type: 'usage', inputTokens: 10, outputTokens: 2, costUsd: 0.01 },
        done(1),
      ],
    ]);
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1)],
      changes: [],
    });
    expect(s.events).toEqual([
      { type: 'text', delta: 'Hello ' },
      { type: 'text', delta: 'author.' },
      { type: 'usage', inputTokens: 10, outputTokens: 2, costUsd: 0.01 },
    ]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it.each([
    ['maxTokens', { kind: 'limit', which: 'maxTokens' }],
    ['refusal', { kind: 'refused' }],
  ] as const)('ends %s without keeping the partial conversation', async (stop, ending) => {
    const s = setup([[{ type: 'text', delta: 'Partial' }, done(1, stop)]]);
    expect(await runReply(s.options)).toEqual({ ending, messages: history, changes: [] });
    expect(s.events).toEqual([{ type: 'text', delta: 'Partial' }]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('stops before requesting a turn when already aborted', async () => {
    const s = setup([]);
    s.controller.abort();
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, []);
  });

  it('stops during a stream and discards its partial conversation', async () => {
    const s = setup([[{ type: 'text', delta: 'Partial' }, done(1)]]);
    s.options.onEvent = (event) => {
      s.events.push(event);
      s.controller.abort();
    };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'text', delta: 'Partial' }]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('preserves a provider error and discards the partial conversation', async () => {
    const s = setup([]);
    const error = new ProviderError('rateLimit', 'openai', 'Slow down', 429);
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield* [];
        throw error;
      },
    };
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: { kind: 'providerError', error },
      messages: history,
      changes: [],
    });
    expect({
      kind: result.ending.kind === 'providerError' ? result.ending.error.kind : undefined,
      message: result.ending.kind === 'providerError' ? result.ending.error.message : undefined,
      provider: result.ending.kind === 'providerError' ? result.ending.error.provider : undefined,
      status: result.ending.kind === 'providerError' ? result.ending.error.status : undefined,
    }).toEqual({ kind: 'rateLimit', message: 'Slow down', provider: 'openai', status: 429 });
    if (result.ending.kind !== 'providerError') throw new Error('Expected provider error');
    expect(result.ending.error).toBe(error);
    expect(s.events).toEqual([]);
  });

  it('rejects unexpected client errors', async () => {
    const s = setup([]);
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield* [];
        throw new Error('broken client');
      },
    };
    await expect(runReply(s.options)).rejects.toThrow('broken client');
    expect(s.events).toEqual([]);
  });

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

  it('does not apply the forty-first call', async () => {
    const titles = Array.from({ length: 41 }, (_, i) => `Title ${String.fromCharCode(65 + i)}`);
    const calls = titles.map((text, index) =>
      call(String(index), 'text_set', { key: 'title', text }),
    );
    const s = setup([[...calls, done(1, 'toolCalls')]]);
    const changes = titles
      .slice(0, 40)
      .map((text) => ({ operation: 'text.set', label: `Set the title to “${text}”` }));
    const before = structuredClone(s.options.project());
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'limit', which: 'toolCalls' },
      messages: history,
      changes,
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: { ...before.spec, chrome: { ...before.spec.chrome, title: titles[39] } },
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('ends on the second identical schema refusal without treating a refusal as a successful call', async () => {
    const invalid = { key: 'headline', text: 'x' };
    const s = setup([
      [call('a', 'text_set', invalid), done(1, 'toolCalls')],
      [call('b', 'text_set', invalid), done(2, 'toolCalls')],
      [call('c', 'text_set', invalid), done(3, 'toolCalls')],
    ]);
    const message = '“key” must be one of title, subtitle, source, byline, footer.';
    const toolMessage = (id: string): NativeMessage => ({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id,
            name: 'text_set',
            content: `text_set failed: ${message}${REFUSAL_WARNING}`,
            isError: true,
          },
        ],
      },
    });
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'failed', operation: 'text_set', message },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage('a')]),
    ]);
    expect(toolContent(s.client.requests[1].messages[3])).toEqual(
      expect.stringContaining('text_set'),
    );
  });

  it('refuses identical edits across rounds and ends failed on the second repeat refusal', async () => {
    const input = { key: 'title', text: 'Annual revenue' };
    const s = setup([
      [call('a', 'text_set', input), done(1, 'toolCalls')],
      [call('b', 'text_set', { text: 'Annual revenue', key: 'title' }), done(2, 'toolCalls')],
      [call('c', 'text_set', input), done(3, 'toolCalls')],
      [
        call('d', 'text_set', input),
        call('e', 'text_set', { key: 'title', text: 'Too late' }),
        done(4, 'toolCalls'),
      ],
    ]);
    const before = structuredClone(s.options.project());
    const applied: unknown[] = [];
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      applied.push(operation);
      return apply(operation);
    };
    const message =
      'You already made that exact call in this reply. Make a different change or finish.';
    const change = { operation: 'text.set', label: 'Set the title to “Annual revenue”' };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'failed', operation: 'text_set', message },
      messages: history,
      changes: [change],
    });
    expect(applied).toEqual([{ name: 'text.set', input }]);
    expect(s.options.project()).toEqual({
      ...before,
      spec: { ...before.spec, chrome: { ...before.spec.chrome, title: 'Annual revenue' } },
    });
    const results = [
      {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [{ id: 'a', name: 'text_set', content: change.label, isError: false }],
        },
      },
      ...['b'].map((id) => ({
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id,
              name: 'text_set',
              content: `text_set failed: ${message}${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      })),
    ];
    expect(s.client.requests.map((sent) => sent.messages.at(-1))).toEqual([user, ...results]);
    expect(s.events).toEqual([{ type: 'change', change }]);
  });

  it('executes different inputs and tool names, and forgets repeats between replies', async () => {
    const s = setup([
      [
        call('a', 'text_set', { key: 'title', text: 'Annual revenue' }),
        call('b', 'text_set', { text: 'Revenue trend', key: 'title' }),
        call('c', 'text_setAltText', { key: 'title', text: 'Revenue trend' }),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const before = structuredClone(s.options.project());
    const changes = [
      { operation: 'text.set', label: 'Set the title to “Annual revenue”' },
      { operation: 'text.set', label: 'Set the title to “Revenue trend”' },
      { operation: 'text.setAltText', label: 'Set the alt text' },
    ];
    const first = await runReply(s.options);
    expect(first.ending).toEqual({ kind: 'done' });
    expect(first.changes).toEqual(changes);
    expect(s.options.project()).toEqual({
      ...before,
      spec: {
        ...before.spec,
        chrome: { ...before.spec.chrome, title: 'Revenue trend' },
        a11y: { ...before.spec.a11y, description: 'Revenue trend' },
      },
    });
    const next = scriptedClient([
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ]);
    const second = await runReply({ ...s.options, client: next, messages: first.messages });
    expect(second.ending).toEqual({ kind: 'done' });
    expect(second.changes).toEqual([changes[0]]);
    expect(s.options.project()).toEqual({
      ...before,
      spec: {
        ...before.spec,
        chrome: { ...before.spec.chrome, title: 'Annual revenue' },
        a11y: { ...before.spec.a11y, description: 'Revenue trend' },
      },
    });
  });

  it('allows identical compute_rows reads and refreshes them after an edit', async () => {
    const input = {
      transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
    };
    const s = setup([
      [call('a', 'compute_rows', input), done(1, 'toolCalls')],
      [call('b', 'data_setFilter', { column: 'company', value: 'Amazon' }), done(2, 'toolCalls')],
      [call('c', 'compute_rows', input), done(3, 'toolCalls')],
      [done(4)],
    ]);
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual([
      { operation: 'data.setFilter', label: 'Filter to company Amazon' },
    ]);
    expect(
      [1, 3].map((turn) =>
        JSON.parse(toolContent(s.client.requests[turn].messages.at(-1) ?? user)),
      ),
    ).toEqual([
      {
        columns: ['total'],
        rows: [{ total: 8372 }],
        totalRows: 1,
        truncated: false,
        sources: { total: 'revenue' },
      },
      {
        columns: ['total'],
        rows: [{ total: 2862 }],
        totalRows: 1,
        truncated: false,
        sources: { total: 'revenue' },
      },
    ]);
  });

  it.each([
    ['allows five different refusals followed by success', 5, false],
    ['ends on six different refusals with the sixth message', 6, true],
  ] as const)('%s', async (_name, count, failed) => {
    const figures = Array.from({ length: count }, (_, i) => 99990 + i);
    const errors = figures.map(
      (figure) =>
        `The figure “${figure}” is not supported. Use a value from the data, or compute it with compute_rows first.`,
    );
    const s = setup([
      ...figures.map((figure, i) => [
        call(String(i), 'text_set', { key: 'title', text: `Revenue ${figure}` }),
        done(i + 1, 'toolCalls'),
      ]),
      [
        call('success', 'text_set', { key: 'title', text: 'Annual revenue' }),
        done(count + 1, 'toolCalls'),
      ],
      [done(count + 2)],
    ]);
    const before = structuredClone(s.options.project());
    const messages = [...history, user];
    const expectedRequests = [];
    for (let i = 0; i < count; i++) {
      expectedRequests.push(request([...messages]));
      if (failed && i === count - 1) break;
      messages.push(native(i + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: 'text_set',
              content: `text_set failed: ${errors[i]}${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      });
    }
    const changes = [{ operation: 'text.set', label: 'Set the title to “Annual revenue”' }];
    if (!failed) {
      expectedRequests.push(request([...messages]));
      messages.push(native(count + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [{ id: 'success', name: 'text_set', content: changes[0].label, isError: false }],
        },
      });
      expectedRequests.push(request([...messages]));
      messages.push(native(count + 2));
    }
    expect(await runReply(s.options)).toEqual({
      ending: failed
        ? { kind: 'failed', operation: 'text_set', message: errors[5] }
        : { kind: 'done' },
      messages: failed ? history : messages,
      changes: failed ? [] : changes,
    });
    expect(s.options.project()).toEqual(
      failed
        ? before
        : {
            ...before,
            spec: { ...before.spec, chrome: { ...before.spec.chrome, title: 'Annual revenue' } },
          },
    );
    expect(s.events).toEqual(failed ? [] : changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, expectedRequests);
  });

  it('ends on the second identical refusal even when the input changes', async () => {
    const s = setup([
      [call('a', 'text_set', { key: 'invalid', text: 'First attempt' }), done(1, 'toolCalls')],
      [call('b', 'text_set', { key: 'invalid', text: 'Changed attempt' }), done(2, 'toolCalls')],
      [done(3)],
    ]);
    const before = structuredClone(s.options.project());
    const message = '“key” must be one of title, subtitle, source, byline, footer.';
    const refusal: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: `text_set failed: ${message}${REFUSAL_WARNING}`,
            isError: true,
          },
        ],
      },
    };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'failed', operation: 'text_set', message },
      messages: history,
      changes: [],
    });
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), refusal]),
    ]);
    expect(s.options.project()).toEqual(before);
    expect(s.events).toEqual([]);
  });

  it('keeps interleaved refusal counts and messages separate for each tool', async () => {
    const steps = [
      { name: 'text_set', figure: 99990 },
      { name: 'suggest_text', figure: 99991 },
      { name: 'text_set', figure: 99992 },
      { name: 'suggest_text', figure: 99993 },
      { name: 'text_set', figure: 99994 },
      { name: 'suggest_text', figure: 99995 },
      { name: 'text_set', figure: 99994 },
    ];
    const s = setup([
      ...steps.map((step, i) => [
        call(
          String(i),
          step.name,
          step.name === 'text_set'
            ? { key: i === 6 ? 'subtitle' : 'title', text: `Revenue ${step.figure}` }
            : { field: 'title', options: [`Revenue ${step.figure}`] },
        ),
        done(i + 1, 'toolCalls'),
      ]),
      [done(8)],
    ]);
    const before = structuredClone(s.options.project());
    const messages = [...history, user];
    const expectedRequests = [];
    for (const [i, step] of steps.entries()) {
      expectedRequests.push(request([...messages]));
      if (i === 6) break;
      messages.push(native(i + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: step.name,
              content: `${step.name} failed: The figure “${step.figure}” is not supported. Use a value from the data, or compute it with compute_rows first.${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      });
    }
    expect(await runReply(s.options)).toEqual({
      ending: {
        kind: 'failed',
        operation: 'text_set',
        message:
          'The figure “99994” is not supported. Use a value from the data, or compute it with compute_rows first.',
      },
      messages: history,
      changes: [],
    });
    expectRequests(s.client.requests, expectedRequests);
    expect(s.options.project()).toEqual(before);
    expect(s.events).toEqual([]);
  });

  it('a success resets both the refusal count and the previous refusal message', async () => {
    const steps = [
      { key: 'title', figure: 99990 },
      { key: 'subtitle', figure: 99991 },
      { key: 'title', text: 'Annual revenue' },
      { key: 'footer', figure: 99991 },
      { key: 'subtitle', figure: 99992 },
      { key: 'subtitle', figure: 99993 },
      { key: 'subtitle', figure: 99994 },
    ];
    const s = setup([
      ...steps.map((step, i) => [
        call(String(i), 'text_set', { key: step.key, text: step.text ?? `Revenue ${step.figure}` }),
        done(i + 1, 'toolCalls'),
      ]),
      [done(8)],
    ]);
    const before = structuredClone(s.options.project());
    const change = { operation: 'text.set', label: 'Set the title to “Annual revenue”' };
    const messages = [...history, user];
    const expectedRequests = [];
    for (const [i, step] of steps.entries()) {
      expectedRequests.push(request([...messages]));
      messages.push(native(i + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: 'text_set',
              content: step.text
                ? change.label
                : `text_set failed: The figure “${step.figure}” is not supported. Use a value from the data, or compute it with compute_rows first.${REFUSAL_WARNING}`,
              isError: !step.text,
            },
          ],
        },
      });
    }
    expectedRequests.push(request([...messages]));
    messages.push(native(8));
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages,
      changes: [change],
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: { ...before.spec, chrome: { ...before.spec.chrome, title: 'Annual revenue' } },
    });
    expect(s.events).toEqual([{ type: 'change', change }]);
    expectRequests(s.client.requests, expectedRequests);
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
        message: '“key” must be one of title, subtitle, source, byline, footer.',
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
    s.options.apply = (operation) => {
      const outcome = apply(operation);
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

  it('computes rows from the current project and uses the result for a later draft', async () => {
    const input = {
      transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
    };
    const s = setup([
      [call('f', 'data_setFilter', { column: 'company', value: 'Amazon' }), done(1, 'toolCalls')],
      [call('c', 'compute_rows', input), done(2, 'toolCalls')],
      [call('t', 'text_set', { key: 'title', text: 'Amazon revenue 2862' }), done(3, 'toolCalls')],
      [done(4)],
    ]);
    const applied: string[] = [];
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      applied.push(operation.name);
      return apply(operation);
    };
    const result = await runReply(s.options);
    const filtered = s.client.requests[1].messages[3];
    const computed = s.client.requests[2].messages[5];
    const edited = s.client.requests[3].messages[7];
    const changes = [
      { operation: 'data.setFilter', label: 'Filter to company Amazon' },
      { operation: 'text.set', label: 'Set the title to “Amazon revenue 2862”' },
    ];
    expect(filtered).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'f',
            name: 'data_setFilter',
            content: expect.stringContaining(changes[0].label),
            isError: false,
          },
        ],
      },
    });
    expect(computed).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [{ id: 'c', name: 'compute_rows', content: expect.any(String), isError: false }],
      },
    });
    expect(JSON.parse(toolContent(computed))).toEqual({
      columns: ['total'],
      rows: [{ total: 2862 }],
      totalRows: 1,
      truncated: false,
      sources: { total: 'revenue' },
    });
    expect(edited).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 't',
            name: 'text_set',
            content: expect.stringContaining(changes[1].label),
            isError: false,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [
        ...history,
        user,
        native(1),
        filtered,
        native(2),
        computed,
        native(3),
        edited,
        native(4),
      ],
      changes,
    });
    expect(applied).toEqual(['data.setFilter', 'text.set']);
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), filtered]),
      request([...history, user, native(1), filtered, native(2), computed]),
      request([...history, user, native(1), filtered, native(2), computed, native(3), edited]),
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

  it('does not request a twenty-first turn', async () => {
    const turns = Array.from({ length: 20 }, (_, i) => [
      call(String(i), 'suggest_text', {
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      }),
      done(i + 1, 'toolCalls'),
    ]);
    const s = setup(turns);
    const result = await runReply(s.options);
    const messages: NativeMessage[] = [...history, user];
    const requests = [];
    for (let i = 0; i < 20; i++) {
      requests.push(request([...messages]));
      messages.push(native(i + 1));
      if (i < 19) {
        const toolMessage = s.client.requests[i + 1].messages.at(-1);
        expect(toolMessage).toEqual({
          provider: 'openai',
          message: {
            role: 'tool',
            results: [
              { id: String(i), name: 'suggest_text', content: expect.any(String), isError: false },
            ],
          },
        });
        if (!toolMessage) throw new Error('Missing tool result');
        messages.push(toolMessage);
      }
    }
    expect(result).toEqual({
      ending: { kind: 'limit', which: 'turns' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual(
      Array.from({ length: 20 }, (_, i) => ({
        type: 'suggestions',
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      })),
    );
    expectRequests(s.client.requests, requests);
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

  it('refuses non-aggregate computations when row sharing is off', async () => {
    const s = setup([
      [
        call('c', 'compute_rows', {
          transforms: [{ filter: { field: 'company', equal: 'Amazon' } }],
        }),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    s.options.sendRows = false;
    const result = await runReply(s.options);
    const first = s.client.requests[1].messages[3];
    expect(first).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'c',
            name: 'compute_rows',
            content: expect.stringContaining('Rows are not sent for this chart'),
            isError: true,
          },
        ],
      },
    });
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), first, native(2)],
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), first]),
    ]);
  });

  it('finishes on the twentieth turn after nineteen tool turns', async () => {
    const turns = Array.from({ length: 19 }, (_, i) => [
      call(String(i), 'suggest_text', {
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      }),
      done(i + 1, 'toolCalls'),
    ]);
    const s = setup([...turns, [done(20)]]);
    const result = await runReply(s.options);
    const messages: NativeMessage[] = [...history, user];
    const requests = [];
    for (let i = 0; i < 19; i++) {
      requests.push(request([...messages]));
      const reply = s.client.requests[i + 1].messages.at(-1);
      expect(reply).toEqual({
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            { id: String(i), name: 'suggest_text', content: expect.any(String), isError: false },
          ],
        },
      });
      if (!reply) throw new Error('Missing tool result');
      messages.push(native(i + 1), reply);
    }
    requests.push(request([...messages]));
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...messages, native(20)],
      changes: [],
    });
    expect(s.events).toEqual(
      Array.from({ length: 19 }, (_, i) => ({
        type: 'suggestions',
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      })),
    );
    expectRequests(s.client.requests, requests);
  });

  it.each([
    ['25 distinct edits over several rounds finish', 25, false],
    ['40 calls finish at the limit', 40, false],
    ['41 calls across turns stop at 40', 41, true],
  ] as const)('%s', async (_name, count, limited) => {
    const titles = Array.from({ length: count }, (_, i) => `Title ${String.fromCharCode(65 + i)}`);
    const calls = titles.map((text, i) => call(String(i), 'text_set', { key: 'title', text }));
    const rounds = [calls.slice(0, 10), calls.slice(10, 20), calls.slice(20)];
    const s = setup([
      ...rounds.map((round, i) => [...round, done(i + 1, 'toolCalls')]),
      ...(limited ? [] : [[done(4)]]),
    ]);
    const before = structuredClone(s.options.project());
    const changes = titles.slice(0, 40).map((text) => ({
      operation: 'text.set',
      label: `Set the title to “${text}”`,
    }));
    const result = await runReply(s.options);
    const messages = [...history, user];
    const requests = [];
    for (let i = 0; i < rounds.length; i++) {
      requests.push(request([...messages]));
      messages.push(native(i + 1));
      if (limited && i === rounds.length - 1) break;
      messages.push({
        provider: 'openai',
        message: {
          role: 'tool',
          results: rounds[i].map((_event, j) => ({
            id: String(i * 10 + j),
            name: 'text_set',
            content: changes[i * 10 + j].label,
            isError: false,
          })),
        },
      });
    }
    if (!limited) {
      requests.push(request([...messages]));
      messages.push(native(4));
    }
    expect(result).toEqual({
      ending: limited ? { kind: 'limit', which: 'toolCalls' } : { kind: 'done' },
      messages: limited ? history : messages,
      changes,
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: {
        ...before.spec,
        chrome: { ...before.spec.chrome, title: titles[Math.min(count, 40) - 1] },
      },
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, requests);
  });

  it('reports an apply reference on the change event and result', async () => {
    const s = setup([
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ]);
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      const outcome = apply(operation);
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

  it('rejects an AbortError when the signal was not aborted', async () => {
    const s = setup([]);
    const error = new DOMException('Unrelated abort', 'AbortError');
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield* [];
        throw error;
      },
    };
    await expect(runReply(s.options)).rejects.toBe(error);
    expect(s.events).toEqual([]);
    expect(s.controller.signal.aborted).toBe(false);
  });

  it('does not carry computed figures into the next reply', async () => {
    const input = {
      transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
    };
    const s = setup([[call('c', 'compute_rows', input), done(1, 'toolCalls')], [done(2)]]);
    const first = await runReply(s.options);
    const computed = s.client.requests[1].messages[3];
    expect(computed).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [{ id: 'c', name: 'compute_rows', content: expect.any(String), isError: false }],
      },
    });
    expect(JSON.parse(toolContent(computed))).toEqual({
      columns: ['total'],
      rows: [{ total: 8372 }],
      totalRows: 1,
      truncated: false,
      sources: { total: 'revenue' },
    });
    expect(first).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), computed, native(2)],
      changes: [],
    });
    const next = scriptedClient([
      [call('t', 'text_set', { key: 'title', text: 'Total revenue 8372' }), done(3, 'toolCalls')],
      [done(4)],
    ]);
    s.options.client = next;
    s.options.messages = first.messages;
    const second = await runReply(s.options);
    const rejected = next.requests[1].messages.at(-1);
    if (!rejected) throw new Error('Missing tool result');
    expect(rejected).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 't',
            name: 'text_set',
            content: expect.stringContaining('The figure “8372” is not supported.'),
            isError: true,
          },
        ],
      },
    });
    expect(second).toEqual({
      ending: { kind: 'done' },
      messages: [...first.messages, user, native(3), rejected, native(4)],
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(next.requests, [
      request([...first.messages, user]),
      request([...first.messages, user, native(3), rejected]),
    ]);
  });
});
