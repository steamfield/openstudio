/** Distinguishes privacy refusals from bad inputs in chart and suggestion replies. */
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { runReply, SYSTEM_PROMPT } from './loop';
import { call, done, history, REFUSAL_WARNING, setup, toolResultsAfter } from './loop.test-support';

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

const sales = newProject(
  tableSpec([
    { Region: 'North', 2023: 80, 2024: 100 },
    { Region: 'South', 2023: 100, 2024: 90 },
    { Region: 'East', 2023: 40, 2024: 60 },
    { Region: 'West', 2023: 0, 2024: 12 },
  ]),
);
const east = { field: 'Region', equal: 'East' };
const sum = { aggregate: [{ op: 'sum', field: '2023', as: 'Sales' }], groupby: [] };
const mean = { aggregate: [{ op: 'mean', field: '2023', as: 'Sales' }], groupby: [] };
const grouped = { ...mean, groupby: ['Region'] };
const groupReason =
  'Rows are not sent for this chart, so each group must combine at least two rows. Group by fewer columns.';

function refused(id: string, message: string) {
  return {
    id,
    name: 'compute_rows',
    isError: true,
    content: `compute_rows failed: ${message}${REFUSAL_WARNING}`,
  };
}

function overall(Sales: number) {
  return {
    id: 'all',
    name: 'compute_rows',
    isError: false,
    content: JSON.stringify({
      columns: ['Sales'],
      rows: [{ Sales }],
      totalRows: 1,
      truncated: false,
      sources: { Sales: '2023' },
    }),
  };
}

it('keeps the sharing offer after the East lookup and refuses the total without East', async () => {
  const s = setup(
    [
      [
        call('east', 'compute_rows', { transforms: [{ filter: east }], columns: ['2023'] }),
        done(1, 'toolCalls'),
      ],
      [call('all', 'compute_rows', { transforms: [sum] }), done(2, 'toolCalls')],
      [
        { type: 'text', delta: 'I can subtract.' },
        call('others', 'compute_rows', { transforms: [{ filter: { not: east } }, sum] }),
        done(3, 'toolCalls'),
      ],
      [{ type: 'text', delta: 'East was 40.' }, done(4)],
    ],
    'What was East’s exact 2023 value? Check the East row only. Don’t edit the chart.',
    sales,
  );
  const reply = await runReply({ ...s.options, sendRows: false });
  expect(s.events).toEqual([]);
  expect(reply).toEqual({
    ending: { kind: 'failed', operation: 'compute_rows', code: 'rowsWithheld', message: reason },
    changes: [],
    messages: history,
  });
  expect([1, 2, 3].map((turn) => toolResultsAfter(s, turn))).toEqual([
    [refused('east', reason)],
    [overall(220)],
    [
      refused(
        'others',
        'Rows are not sent for this chart, so filters cannot leave out exactly one row before the first aggregate step.',
      ),
    ],
  ]);
});

it('keeps the sharing offer when an overall mean replaces the requested regional means', async () => {
  const s = setup(
    [
      [call('regions', 'compute_rows', { transforms: [grouped] }), done(1, 'toolCalls')],
      [call('all', 'compute_rows', { transforms: [mean] }), done(2, 'toolCalls')],
      [{ type: 'text', delta: 'The overall mean is 55.' }, done(3)],
    ],
    'List mean 2023 sales by Region. Do not edit the chart.',
    sales,
  );
  const reply = await runReply({ ...s.options, sendRows: false });
  expect([1, 2].map((turn) => toolResultsAfter(s, turn))).toEqual([
    [refused('regions', groupReason)],
    [overall(55)],
  ]);
  expect(s.events).toEqual([]);
  expect(reply).toEqual({
    ending: {
      kind: 'failed',
      operation: 'compute_rows',
      code: 'rowsWithheld',
      message: groupReason,
    },
    changes: [],
    messages: history,
  });
});

it('keeps edits and the original group refusal through a correctable detail refusal', async () => {
  const s = setup(
    [
      [
        call('edit', 'text_set', { key: 'title', text: 'Sales' }),
        call('regions', 'compute_rows', { transforms: [grouped] }),
        done(1, 'toolCalls'),
      ],
      [call('list', 'compute_rows', { transforms: [] }), done(2, 'toolCalls')],
      [call('all', 'compute_rows', { transforms: [mean] }), done(3, 'toolCalls')],
      [{ type: 'text', delta: 'The overall mean is 55.' }, done(4)],
    ],
    'Title the table Sales and list mean sales by region.',
    sales,
  );
  const change = { operation: 'text.set', label: 'Set the title to “Sales”' };
  expect(await runReply({ ...s.options, sendRows: false })).toEqual({
    ending: {
      kind: 'failed',
      operation: 'compute_rows',
      code: 'rowsWithheld',
      message: groupReason,
    },
    changes: [change],
    messages: history,
  });
  expect(s.events).toEqual([{ type: 'change', change }]);
});

it('keeps a blocked lookup when a later tool fails twice', async () => {
  const s = setup(
    [
      [call('east', 'compute_rows', { transforms: [{ filter: east }] }), done(1, 'toolCalls')],
      [call('all', 'compute_rows', { transforms: [sum] }), done(2, 'toolCalls')],
      [call('a', 'compute_rows', {}), call('b', 'compute_rows', {}), done(3, 'toolCalls')],
    ],
    'What was East’s exact 2023 value?',
    sales,
  );
  expect(await runReply({ ...s.options, sendRows: false })).toEqual({
    ending: { kind: 'failed', operation: 'compute_rows', code: 'rowsWithheld', message: reason },
    changes: [],
    messages: history,
  });
  expect(s.events).toEqual([]);
});

it('shows a comparison made after a blocked lookup and keeps the sharing offer', async () => {
  const s = setup(
    [
      [call('east', 'compute_rows', { transforms: [{ filter: east }] }), done(1, 'toolCalls')],
      [
        call('change', 'compare_values', {
          shape: 'wide',
          label: 'Region',
          start: '2023',
          end: '2024',
          measure: 'absolute',
          ranking: 'all',
        }),
        done(2, 'toolCalls'),
      ],
    ],
    'What was East’s exact 2023 value?',
    sales,
  );
  expect(await runReply({ ...s.options, sendRows: false })).toEqual({
    ending: { kind: 'failed', operation: 'compute_rows', code: 'rowsWithheld', message: reason },
    changes: [],
    messages: history,
  });
  expect(s.events).toEqual([
    { type: 'comparison', local: true, comparison: expect.objectContaining({ leaders: [] }) },
  ]);
});
