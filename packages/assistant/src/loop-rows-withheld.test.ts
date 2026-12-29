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
      call('b', 'compute_rows', {
        transforms: [{ aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: [] }],
      }),
      done(2, 'toolCalls'),
    ],
    [done(3)],
  ]);
  const reply = await runReply({ ...s.options, sendRows: false, system: SYSTEM_PROMPT });
  expect(reply.ending).toEqual({ kind: 'done' });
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
    'Never ask the author to paste withheld rows or values into the conversation.',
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
