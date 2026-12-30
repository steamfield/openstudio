/** Follows comparisons through real operation, history and permission paths. */

import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { runReply } from './loop';
import {
  call,
  done,
  history,
  REFUSAL_WARNING,
  setup,
  toolResultsAfter,
  user,
} from './loop.test-support';

const project = newProject(
  tableSpec([
    { Region: 'North', 2023: 80, 2024: 100 },
    { Region: 'South', 2023: 100, 2024: 90 },
    { Region: 'East', 2023: 40, 2024: 60 },
    { Region: 'West', 2023: 0, 2024: 12 },
  ]),
);
const input = {
  shape: 'wide',
  label: 'Region',
  start: '2023',
  end: '2024',
  measure: 'percent',
  ranking: 'largestGain',
};
const comparison = call('c', 'compare_values', input);
const wrong = { type: 'text', delta: 'West gained the most.' } as const;
const title = 'East gained 50% from 2023 to 2024';
const edit = call('e', 'text_set', { key: 'title', text: title });
const change = { operation: 'text.set', label: `Set the title to “${title}”` };

it('finishes a read-only comparison with one host answer, then recalculates the follow-up', async () => {
  const s = setup(
    [
      [wrong, comparison, wrong, done(1, 'toolCalls')],
      [call('d', 'compare_values', { ...input, measure: 'absolute' }), done(2, 'toolCalls')],
    ],
    undefined,
    project,
  );
  const first = await runReply(s.options);
  const summary = 'East had the largest percentage gain at +50%.';
  expect(first).toEqual({
    ending: { kind: 'done' },
    changes: [],
    messages: [...history, user, s.client.assistantMessage(`Region from 2023 to 2024. ${summary}`)],
  });
  const next = await runReply({
    ...s.options,
    mode: 'opendata-edit',
    messages: first.messages,
    request: 'Who tied in absolute terms?',
  });
  expect(next).toEqual({
    ending: { kind: 'done' },
    changes: [],
    messages: [
      ...first.messages,
      s.client.userMessage('Who tied in absolute terms?'),
      s.client.assistantMessage(
        'Region from 2023 to 2024. East and North tied for the largest absolute gain at +20.',
      ),
    ],
  });
  expect(
    s.client.requests.map((r) => r.tools.filter((t) => t.name === 'compare_values').length),
  ).toEqual([1, 1]);
  expect(
    s.events.flatMap((e) => (e.type === 'comparison' ? [e.comparison.conclusion] : [])),
  ).toEqual([summary, 'East and North tied for the largest absolute gain at +20.']);
  expect(s.options.project()).toEqual(project);
});

it('ends locally with only a receipt in later provider messages', async () => {
  const s = setup(
    [
      [call('a', 'compute_rows', { transforms: [] }), done(1, 'toolCalls')],
      [wrong, comparison, done(2, 'toolCalls')],
      [done(3)],
    ],
    undefined,
    project,
  );
  const first = await runReply({ ...s.options, sendRows: false });
  expect(s.events.filter((event) => event.type === 'text')).toEqual([]);
  await runReply({ ...s.options, messages: first.messages });
  expect(s.client.requests.map((r) => r.messages)).toEqual([
    [...history, user],
    [
      ...history,
      user,
      { provider: 'openai', message: { role: 'assistant', turn: 1 } },
      {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: 'a',
              name: 'compute_rows',
              isError: true,
              content: `compute_rows failed: Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.${REFUSAL_WARNING}`,
            },
          ],
        },
      },
    ],
    [...history, user, s.client.assistantMessage('Calculated locally.'), user],
  ]);
  expect(
    s.events.flatMap((e) => (e.type === 'comparison' ? [[e.local, e.comparison.leaders]] : [])),
  ).toEqual([[true, ['East']]]);
});

it('shares structured evidence with an edit and checks its years and calculated figure', async () => {
  const s = setup(
    [
      [call('c', 'compare_values', { ...input, forEdit: true }), done(1, 'toolCalls')],
      [edit, done(2, 'toolCalls')],
      [done(3)],
    ],
    undefined,
    project,
  );
  const reply = await runReply(s.options);
  expect(reply.changes).toEqual([change]);
  expect(toolResultsAfter(s, 1)).toEqual([
    { id: 'c', name: 'compare_values', isError: false, content: expect.any(String) },
  ]);
  expect(JSON.parse(toolResultsAfter(s, 1)[0].content)).toEqual({
    input,
    leaders: ['East'],
    totalRows: 4,
    truncated: false,
    conclusion: 'East had the largest percentage gain at +50%.',
    omitted: 0,
    rows: [
      { label: 'North', start: 80, end: 100, absolute: 20, percent: 25 },
      { label: 'South', start: 100, end: 90, absolute: -10, percent: -10 },
      { label: 'East', start: 40, end: 60, absolute: 20, percent: 50 },
      {
        label: 'West',
        start: 0,
        end: 12,
        absolute: 12,
        percent: null,
        reason: 'Undefined because 2023 is zero.',
      },
    ],
  });
});

it('uses only successful comparisons to support years later or earlier in the same batch', async () => {
  const text = 'Sales from 2023 to 2024';
  const draft = call('d', 'text_set', { key: 'title', text });
  for (const calls of [
    [draft, comparison],
    [comparison, draft],
    [draft, call('bad', 'compare_values', { ...input, label: 'Missing' })],
  ]) {
    const s = setup([[...calls, done(1, 'toolCalls')], [done(2)]], undefined, project);
    expect((await runReply(s.options)).changes).toEqual(
      calls.includes(comparison)
        ? [{ operation: 'text.set', label: `Set the title to “${text}”` }]
        : [],
    );
  }
});

it('stops a mixed edit for permission before exposing local evidence or applying the draft', async () => {
  const s = setup([[comparison, edit, done(1, 'toolCalls')]], undefined, project);
  expect(await runReply({ ...s.options, sendRows: false })).toEqual({
    ending: {
      kind: 'failed',
      operation: 'compare_values',
      code: 'rowsWithheld',
      message: 'Share rows to use the comparison in an edit.',
    },
    changes: [],
    messages: history,
  });
  expect(s.options.project()).toEqual(project);
});

it('rejects prose and malformed fields and allows the model to correct the call', async () => {
  const s = setup(
    [
      [
        call('bad', 'compare_values', { ...input, formula: 'return 12' }),
        call('missing', 'compare_values', { ...input, label: null }),
        done(1, 'toolCalls'),
      ],
      [comparison, done(2, 'toolCalls')],
    ],
    undefined,
    project,
  );
  expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
  expect(toolResultsAfter(s, 1).map((r) => [r.id, r.isError, r.content])).toEqual([
    [
      'bad',
      true,
      `compare_values failed: Unexpected comparison field “formula”.${REFUSAL_WARNING}`,
    ],
    [
      'missing',
      true,
      `compare_values failed: Use a column name for “label” when comparing two columns.${REFUSAL_WARNING}`,
    ],
  ]);
});

it('does not offer or execute comparisons in suggestion or data search runs', async () => {
  for (const mode of ['candidates', 'quick-candidates', 'find-data'] as const) {
    const s = setup([[comparison, done(1, 'toolCalls')], [done(2)]], undefined, project);
    await runReply({ ...s.options, mode });
    expect(
      s.client.requests.flatMap((r) => r.tools.filter((t) => t.name === 'compare_values')),
    ).toEqual([]);
    expect(toolResultsAfter(s, 1).map((r) => [r.name, r.isError])).toEqual([
      ['compare_values', true],
    ]);
    expect(s.events).toEqual([]);
  }
});

it('Stop at the comparison boundary wins before any calculation', async () => {
  const s = setup([[comparison, done(1, 'toolCalls')]], undefined, project);
  const offered: string[] = [];
  const reply = await runReply({
    ...s.options,
    onToolStart() {
      offered.push(
        ...s.client.requests[0].tools.filter((t) => t.name === 'compare_values').map((t) => t.name),
      );
      s.controller.abort();
    },
  });
  expect({ offered, reply, events: s.events }).toEqual({
    offered: ['compare_values'],
    reply: { ending: { kind: 'stopped' }, changes: [], messages: history },
    events: [],
  });
});

it('allows the rounded percentage shown in a shared long comparison as evidence', async () => {
  const chart = newProject(
    tableSpec([
      { Region: 'East', Year: 2023, Sales: 3 },
      { Region: 'East', Year: 2024, Sales: 4 },
    ]),
  );
  const request = call('c', 'compare_values', {
    ...input,
    shape: 'long',
    time: 'Year',
    value: 'Sales',
    forEdit: true,
  });
  const text = 'East gained 33.33%';
  const s = setup(
    [
      [request, done(1, 'toolCalls')],
      [call('e', 'text_set', { key: 'title', text }), done(2, 'toolCalls')],
      [done(3)],
    ],
    undefined,
    chart,
  );
  expect((await runReply(s.options)).changes).toEqual([
    { operation: 'text.set', label: 'Set the title to “East gained 33.33%”' },
  ]);
});

it('keeps a late leader and only the first remaining rows in mixed edit evidence', async () => {
  const rows = Array.from({ length: 52 }, (_, i) => ({
    Region: `Group ${i}`,
    2023: 100,
    2024: i === 51 ? 200 : i === 49 ? 173 : 101,
  }));
  const s = setup(
    [
      [call('c', 'compare_values', { ...input, forEdit: true }), done(1, 'toolCalls')],
      [call('e', 'text_set', { key: 'title', text: 'A gain of 73%' }), done(2, 'toolCalls')],
      [done(3)],
    ],
    undefined,
    newProject(tableSpec(rows)),
  );
  const reply = await runReply(s.options);
  expect(JSON.parse(toolResultsAfter(s, 1)[0].content)).toEqual({
    input,
    leaders: ['Group 51'],
    conclusion: 'Group 51 had the largest percentage gain at +100%.',
    omitted: 0,
    totalRows: 52,
    truncated: true,
    rows: [
      { label: 'Group 51', start: 100, end: 200, absolute: 100, percent: 100 },
      ...Array.from({ length: 49 }, (_, i) => ({
        label: `Group ${i}`,
        start: 100,
        end: 101,
        absolute: 1,
        percent: 1,
      })),
    ],
  });
  expect(reply.changes).toEqual([]);
  expect(
    s.events.flatMap((e) => (e.type === 'comparison' ? e.comparison.rows.map((r) => r.label) : [])),
  ).toEqual(rows.map((r) => r.Region));
});

it('bounds a wide tie in both mixed evidence and later message history', async () => {
  const rows = Array.from({ length: 51 }, (_, i) => ({
    Region: `Group ${100 + i}`,
    2023: 100,
    2024: 110,
  }));
  const s = setup(
    [[call('c', 'compare_values', { ...input, forEdit: true }), done(1, 'toolCalls')], [done(2)]],
    undefined,
    newProject(tableSpec(rows)),
  );
  const reply = await runReply(s.options);
  const conclusion = '51 groups tied for the lead.';
  const leaders = rows.slice(0, 50).map((r) => r.Region);
  expect(JSON.parse(toolResultsAfter(s, 1)[0].content)).toEqual({
    input,
    leaders,
    conclusion,
    omitted: 0,
    totalRows: 51,
    truncated: true,
    rows: leaders.map((label) => ({ label, start: 100, end: 110, absolute: 10, percent: 10 })),
  });
  expect(reply.messages).toEqual([
    ...history,
    user,
    s.client.assistantMessage(`Region from 2023 to 2024. ${conclusion}`),
  ]);
});

it('accepts an omitted label for one time series', async () => {
  const chart = newProject(
    tableSpec([
      { Year: 2023, Sales: 125 },
      { Year: 2024, Sales: 100 },
    ]),
  );
  const request = call('c', 'compare_values', {
    shape: 'long',
    time: 'Year',
    value: 'Sales',
    start: '2023',
    end: '2024',
    ranking: 'all',
    measure: 'percent',
  });
  const s = setup([[request, done(1, 'toolCalls')], [done(2)]], undefined, chart);
  expect(await runReply(s.options)).toEqual({
    ending: { kind: 'done' },
    changes: [],
    messages: [
      ...history,
      user,
      s.client.assistantMessage(
        'Sales (Year) from 2023 to 2024. Sales fell from 125 to 100, −20%.',
      ),
    ],
  });
});
