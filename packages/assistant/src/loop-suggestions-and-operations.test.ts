/** `runReply` applying operation calls and emitting suggestions, with the labels, notices and snapshots the model sees back. */
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { describe, expect, it } from 'vitest';
import { runReply } from './loop';
import {
  call,
  checkUser,
  done,
  expectRequests,
  history,
  native,
  REFUSAL_WARNING,
  request,
  setup,
  setupCheck,
  toolResultsAfter,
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
    const change = { operation: 'text.set', label, notice: 'Fields were refreshed.' };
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

function sequenceWithRate(rate: number, nested = false) {
  const sequence = springSequence();
  const note = sequence.annotations?.[1];
  if (!note || !('point' in note) || !('and' in note.point)) throw Error('Missing April point');
  const comparison = { field: 'Rate', equal: rate };
  note.point.and.push(nested ? { and: [comparison] } : comparison);
  return sequence;
}

it.each(['sequence_set', 'sequence_edit'])(
  'keeps correct and incorrect point guesses private for %s when row sharing is off',
  async (name) => {
    const base = monthlyRates();
    const initial = name === 'sequence_set' ? base : { ...base, sequence: springSequence() };
    for (const rate of [42, 44]) {
      const sequence = sequenceWithRate(rate, name === 'sequence_edit');
      const input =
        name === 'sequence_set'
          ? { sequence }
          : { stepId: 'zoom', annotations: sequence.annotations };
      const s = setup(
        [[call('check', name, input), done(1, 'toolCalls')], [done(2)]],
        'Mark April',
        initial,
      );
      s.options.sendRows = false;
      const result = await runReply(s.options);
      expect(toolResultsAfter(s, 1)).toEqual([
        {
          id: 'check',
          name,
          isError: true,
          content: `${name} failed: Rows are not sent for this chart. Identify a point by its date and series only.${REFUSAL_WARNING}`,
        },
      ]);
      expect(result.changes).toEqual([]);
      expect(s.options.project()).toEqual(initial);
    }
  },
);

it.each([true, false])('allows point authoring and retiming with sendRows %s', async (sendRows) => {
  const base = monthlyRates();
  const sequence = sendRows ? sequenceWithRate(42) : springSequence();
  const zoom = sequence.steps[2].spec;
  if (sendRows) zoom.encoding = { ...zoom.encoding, y: { scale: { domain: [42, 100] } } };
  const s = setup(
    [
      [call('set', 'sequence_set', { sequence }), done(1, 'toolCalls')],
      [call('edit', 'sequence_edit', { stepId: 'zoom', atMs: 7500 }), done(2, 'toolCalls')],
      [done(3)],
    ],
    'Mark April',
    base,
  );
  s.options.sendRows = sendRows;
  const result = await runReply(s.options);
  const changed = structuredClone(sequence);
  changed.steps[2].atMs = 7500;
  expect(result.changes).toEqual([
    { operation: 'sequence.set', label: 'Create sequence' },
    { operation: 'sequence.edit', label: 'Move “Zoom to spring” to 7.5 s' },
  ]);
  expect(s.options.project()).toEqual({ ...base, sequence: changed });
});

it('allows a timing-only candidate to keep an existing value predicate when row sharing is off', async () => {
  const project = { ...monthlyRates(), sequence: sequenceWithRate(42) };
  const s = setup(
    [
      [
        call('begin', 'start_candidate', {
          title: 'Delayed zoom',
          caption: 'Hold the focused view longer.',
        }),
        done(1, 'toolCalls'),
      ],
      [call('delay', 'sequence_edit', { stepId: 'zoom', atMs: 7500 }), done(2, 'toolCalls')],
      [done(3)],
    ],
    'Delay the zoom',
    project,
  );
  s.options.mode = 'candidates';
  s.options.sendRows = false;
  const result = await runReply(s.options);
  const expected = structuredClone(project);
  expected.sequence.steps[2].atMs = 7500;
  expect(result.changes).toEqual([
    { operation: 'sequence.edit', label: 'Move “Zoom to spring” to 7.5 s' },
  ]);
  expect(toolResultsAfter(s, 2)).toEqual([
    {
      id: 'delay',
      name: 'sequence_edit',
      content: 'Move “Zoom to spring” to 7.5 s',
      isError: false,
    },
  ]);
  expect(s.options.project()).toEqual(expected);
});

it.each(['zoom', 'step', 'intro', 'insert', 'base'])(
  'keeps Y-bound guesses private for %s with row sharing off',
  async (target) => {
    const name = target === 'intro' || target === 'step' ? 'sequence_set' : 'sequence_edit';
    for (const min of [42, 43]) {
      const sequence = springSequence();
      const initial = name === 'sequence_set' ? monthlyRates() : { ...monthlyRates(), sequence };
      const zoom = sequence.steps[2].spec;
      const y = { scale: { domain: [min, 100] as [number, number] } };
      const spec = { ...zoom, encoding: { ...zoom.encoding, y } };
      let input: unknown = { stepId: 'zoom', spec };
      if (name === 'sequence_set') {
        if (target === 'intro') sequence.intro = { style: 'draw', durationMs: 1200, spec };
        else sequence.steps[2].spec = spec;
        input = { sequence };
      }
      if (target === 'insert') {
        input = {
          stepId: 'detail',
          insert: true,
          atMs: 9000,
          durationMs: 300,
          spec: {
            ...spec,
            annotations: [],
            encoding: { x: { scale: { domain: ['2024-04-01', '2024-04-02'] } }, y },
          },
        };
      }
      if (target === 'base') {
        if ('type' in initial.spec || !initial.spec.encoding.y) throw Error('Missing Y axis');
        initial.spec.encoding.y.scale = { domainMin: min, domainMax: 100 };
        input = { stepId: 'zoom', spec: { ...zoom, encoding: { x: zoom.encoding?.x } } };
      }
      const s = setup(
        [[call('check', name, input), done(1, 'toolCalls')], [done(2)]],
        'Zoom to April',
        initial,
      );
      s.options.sendRows = false;
      const result = await runReply(s.options);
      expect(toolResultsAfter(s, 1)).toEqual([
        {
          id: 'check',
          name,
          isError: true,
          content: `${name} failed: Rows are not sent for this chart. Use an automatic Y axis and omit step limits or use the filtered domain.${REFUSAL_WARNING}`,
        },
      ]);
      expect(result.changes).toEqual([]);
      expect(s.options.project()).toEqual(initial);
    }
  },
);
