/** `runReply` with `compute_rows`: reading the current project, repeating a computation, and figures cited in drafts. */
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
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
  toolContent,
  user,
} from './loop.test-support';
import type { NativeMessage } from './model-client';

describe('assistant reply loop', () => {
  it('repeated compute_rows executes again and reads changed data', async () => {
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

  it('refuses non-aggregate computations when row sharing is off', async () => {
    const s = setup([
      [
        call('c', 'compute_rows', {
          transforms: [{ filter: { field: 'company', equal: 'Amazon' } }],
        }),
        done(1, 'toolCalls'),
      ],
      [{ type: 'text', delta: 'Tell me the value.' }, done(2)],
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
      ending: {
        kind: 'failed',
        operation: 'compute_rows',
        code: 'rowsWithheld',
        message:
          'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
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

  it('finishes after a compute filter refusal teaches the comparison key', async () => {
    const s = setupCheck([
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
      messages: [...history, checkUser, native(1), refusal, native(2), computed, native(3)],
      changes: [],
    });
    expect(s.client.requests.map(({ messages }) => messages)).toEqual([
      [...history, checkUser],
      [...history, checkUser, native(1), refusal],
      [...history, checkUser, native(1), refusal, native(2), computed],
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
    const s = setupCheck([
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
        checkUser,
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
});
