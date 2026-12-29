/** Distinguishes privacy refusals from bad inputs in chart and suggestion replies. */
import { expect, it } from 'vitest';
import { runReply, SYSTEM_PROMPT } from './loop';
import { call, done, history, setup, toolResultsAfter } from './loop.test-support';

const detail = { transforms: [], columns: ['company'] };
const reason =
  'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.';

it.each([
  ['edit', 'compute_rows', detail, reason],
  ['candidates', 'compute_rows', detail, reason],
  [
    'edit',
    'sequence_edit',
    { stepId: 'zoom', spec: { encoding: { y: { scale: { domain: [1, 2] } } } } },
    'Rows are not sent for this chart. Use an automatic Y axis and omit step limits or use the filtered domain.',
  ],
  [
    'edit',
    'sequence_set',
    { sequence: { annotations: [{ point: { field: 'private' } }] } },
    'Rows are not sent for this chart. Identify a point by its date and series only.',
  ],
] as const)(
  'ends a repeated %s %s refusal with a row code',
  async (mode, operation, input, message) => {
    const s = setup([
      [call('a', operation, input), done(1, 'toolCalls')],
      [call('b', operation, input), done(2, 'toolCalls')],
    ]);
    expect(await runReply({ ...s.options, sendRows: false, mode })).toEqual({
      ending: { kind: 'failed', operation, message, code: 'rowsWithheld' },
      messages: history,
      changes: [],
    });
  },
);

it('allows a corrected aggregate without asking for pasted rows', async () => {
  const s = setup([
    [call('a', 'compute_rows', detail), done(1, 'toolCalls')],
    [
      { type: 'text', delta: 'Tell me a value.' },
      call('b', 'compute_rows', {
        transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
      }),
      {
        type: 'done',
        stop: 'toolCalls',
        native: { provider: 'openai', message: { role: 'assistant', content: 'Tell me a value.' } },
      },
    ],
    [{ type: 'text', delta: 'Total revenue was 8372.' }, done(3)],
  ]);
  const reply = await runReply({ ...s.options, sendRows: false, system: SYSTEM_PROMPT });
  expect(s.events).toEqual([{ type: 'text', delta: 'Total revenue was 8372.' }]);
  expect(reply.ending).toEqual({ kind: 'done' });
  expect(JSON.stringify(reply.messages)).not.toContain('Tell me a value.');
  expect(toolResultsAfter(s, 2)).toEqual([
    {
      id: 'b',
      name: 'compute_rows',
      isError: false,
      content: JSON.stringify({
        columns: ['total'],
        rows: [{ total: 8372 }],
        totalRows: 1,
        truncated: false,
        sources: { total: 'revenue' },
      }),
    },
  ]);
  expect(s.client.requests[0].system.split('\n\n')).toContain(
    'If rows are missing from context and you need a value from one row or a small group, call compute_rows for exactly that value so Studio can offer one-time sharing. Never suggest the author supply a value.',
  );
});

it('keeps an ordinary tool failure ordinary even with the identical privacy sentence', async () => {
  const s = setup([
    [call('a', 'compute_rows', {}), call('b', 'compute_rows', {}), done(1, 'toolCalls')],
  ]);
  const reply = await runReply({
    ...s.options,
    mode: 'find-data',
    hostTools: [
      {
        definition: { name: 'compute_rows', description: 'Read data', input: { type: 'object' } },
        async run() {
          return { ok: false, message: reason };
        },
      },
    ],
  });
  expect(reply).toEqual({
    ending: { kind: 'failed', operation: 'compute_rows', message: reason },
    messages: history,
    changes: [],
  });
});

it('keeps edits but hides advice after a sequence refusal, even across an unrelated success', async () => {
  const advice = { type: 'text', delta: 'Supply the point value.' } as const;
  const s = setup([
    [
      call('a', 'sequence_set', { sequence: { annotations: [{ point: { field: 'private' } }] } }),
      done(1, 'toolCalls'),
    ],
    [advice, call('b', 'text_set', { key: 'title', text: 'Revenue' }), done(2, 'toolCalls')],
    [advice, done(3)],
  ]);
  const change = { operation: 'text.set', label: 'Set the title to “Revenue”' };
  expect(await runReply({ ...s.options, mode: 'opendata-edit', sendRows: false })).toEqual({
    ending: {
      kind: 'failed',
      operation: 'sequence_set',
      code: 'rowsWithheld',
      message: 'Rows are not sent for this chart. Identify a point by its date and series only.',
    },
    changes: [change],
    messages: history,
  });
  expect(s.events).toEqual([{ type: 'change', change }]);
});

it('keeps a candidate reply independent of the chart sharing offer', async () => {
  const answer = { type: 'text', delta: 'I can use the column names.' } as const;
  const s = setup([
    [call('a', 'compute_rows', detail), done(1, 'toolCalls')],
    [answer, done(2)],
  ]);
  const reply = await runReply({ ...s.options, mode: 'candidates', sendRows: false });
  expect(reply.ending).toEqual({ kind: 'done' });
  expect(s.events).toEqual([answer]);
});
