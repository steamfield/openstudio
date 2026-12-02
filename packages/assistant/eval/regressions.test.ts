/** Covers malformed area calls, patch refusals, compile dispatch and measured first-change time. */
import { readFileSync } from 'node:fs';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { assistantTools } from '@openstudio/core/assistant/tools';
import type { ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import { parseProject } from '@openstudio/core/project';
import { afterEach, expect, it, vi } from 'vitest';
import type { TurnEvent } from '../src/model-client';
import { scriptedClient } from '../test/scripted-client';
import { runModelCase } from './run-model-case';

const fixture = readFileSync(
  new URL('../../core/src/evaluation/fixtures/visits.studio.json', import.meta.url),
  'utf8',
);
const evaluation: ModelEvaluationCase = {
  name: 'Keep chart',
  project: 'visits.studio.json',
  request: 'Keep this chart',
  expect: { unchanged: true },
  tags: ['cannot'],
};
const done: TurnEvent = {
  type: 'done',
  stop: 'end',
  native: { provider: 'openai', message: { role: 'assistant' } },
};
afterEach(() => vi.useRealTimers());

it.each([
  null,
  {},
  { operation: 'unknown', input: {} },
  { operation: 'legend.setShown', input: { choice: 'off' } },
])('refuses malformed or cross-area calls %j without changing the project', async (input) => {
  const call: TurnEvent = { type: 'toolCall', id: 'bad', name: 'text', input };
  const client = scriptedClient([
    [call, done],
    [call, done],
    [call, done],
  ]);
  expect(
    await runModelCase(evaluation, { client, model: 'eval-model' }, 'area', () => fixture),
  ).toEqual({
    name: evaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: null,
    costUsd: null,
    failures: ['text: Unknown tool. Call one of the tools in this request.'],
    project: parseProject(fixture),
  });
});

it('sends the operation schemas inside each area and preserves context, selected part and native messages', async () => {
  const selected = { ...evaluation, selected: 'chrome:title' };
  const client = scriptedClient([
    [
      {
        type: 'toolCall',
        id: 'text',
        name: 'text',
        input: { operation: 'text.set', input: { key: 'title', text: 'Library visits' } },
      },
      done,
    ],
    [done],
  ]);
  await runModelCase(selected, { client, model: 'eval-model' }, 'area', () => fixture);
  const members = assistantTools().filter((tool) => tool.operation.startsWith('text.'));
  expect(client.requests[0].tools.find((tool) => tool.name === 'text')).toEqual({
    name: 'text',
    description: members.map((tool) => `${tool.operation}: ${tool.description}`).join('\n'),
    input: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: members.map((tool) => tool.operation) },
        input: { anyOf: members.map((tool) => tool.input) },
      },
      required: ['operation', 'input'],
      additionalProperties: false,
    },
  });
  expect(client.requests[1].messages).toEqual([
    {
      provider: 'openai',
      message: {
        role: 'user',
        content: `${evaluation.request}\n\n${renderContext(buildAssistantContext(parseProject(fixture), { sendRows: true, selected: { kind: 'chrome', key: 'title' } }))}`,
      },
    },
    done.native,
    {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'text',
            name: 'text',
            content: 'Set the title to “Library visits”',
            isError: false,
          },
        ],
      },
    },
  ]);
});

it('returns patch validation refusals through runReply without changing the project', async () => {
  const call: TurnEvent = {
    type: 'toolCall',
    id: 'patch',
    name: 'patch_spec',
    input: { patches: [] },
  };
  const client = scriptedClient([
    [call, done],
    [call, done],
    [call, done],
  ]);
  expect(
    await runModelCase(evaluation, { client, model: 'eval-model' }, 'patch', () => fixture),
  ).toEqual({
    name: evaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: null,
    costUsd: null,
    failures: ['patch_spec: patches must be a non-empty array of { pointer, value }.'],
    project: parseProject(fixture),
  });
});

it.each([
  { stop: 'refusal', failure: 'The model refused the request.' },
  { stop: 'maxTokens', failure: 'Reply reached the maxTokens limit.' },
] as const)('reports $stop endings even with an unchanged expectation', async ({
  stop,
  failure,
}) => {
  const client = scriptedClient([[{ ...done, stop }]]);
  expect(
    await runModelCase(evaluation, { client, model: 'eval-model' }, 'named', () => fixture),
  ).toEqual({
    name: evaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: null,
    costUsd: null,
    failures: [failure],
    project: parseProject(fixture),
  });
});

it('compiles a table using the table compiler', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const client = scriptedClient([
    [{ type: 'toolCall', id: 'table', name: 'chartType_choose', input: { type: 'table' } }, done],
    [done],
  ]);
  const changed = await runModelCase(
    { ...evaluation, expect: { pointers: { '/spec/type': 'table' } } },
    { client, model: 'eval-model' },
    'named',
    () => fixture,
  );
  expect(changed).toEqual({
    name: evaluation.name,
    pass: true,
    broken: false,
    firstChangeMs: 0,
    costUsd: null,
    failures: [],
    project: {
      ...parseProject(fixture),
      chartType: 'table',
      sourceColumns: [
        { key: 'Month', label: 'Month', priority: 1, sortable: true },
        { key: 'Visits', label: 'Visits', priority: 1, sortable: true },
      ],
      sourceFields: undefined,
      sourceKey: undefined,
      spec: {
        type: 'table',
        mobileLayout: 'priority',
        pagination: { pageSize: 10 },
        search: true,
        chrome: { title: 'Library visits' },
        data: [
          { Month: 'January', Visits: 420 },
          { Month: 'February', Visits: 550 },
        ],
        columns: [
          { key: 'Month', label: 'Month', priority: 1, sortable: true },
          { key: 'Visits', label: 'Visits', priority: 1, sortable: true },
        ],
      },
    },
  });
});

it('measures the first change only and marks partially reported cost unavailable', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const call: TurnEvent = {
    type: 'toolCall',
    id: 'text',
    name: 'text_set',
    input: { key: 'title', text: 'Library visits' },
  };
  const scripted = scriptedClient([
    [call, { type: 'usage', inputTokens: 1, outputTokens: 1, costUsd: 0.01 }, done],
    [call, { type: 'usage', inputTokens: 2, outputTokens: 1 }, done],
    [done],
  ]);
  const client = {
    ...scripted,
    async *streamTurn(...args: Parameters<typeof scripted.streamTurn>) {
      vi.advanceTimersByTime(25);
      yield* scripted.streamTurn(...args);
    },
  };
  expect(
    await runModelCase(evaluation, { client, model: 'eval-model' }, 'named', () => fixture),
  ).toEqual({
    name: evaluation.name,
    pass: true,
    broken: false,
    firstChangeMs: 25,
    costUsd: null,
    failures: [],
    project: parseProject(fixture),
  });
});
