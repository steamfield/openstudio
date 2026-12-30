/** Exercises headless model replies with scripted streams and real core operations and compilers. */
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { assistantTools } from '@openstudio/core/assistant/tools';
import type { ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import { parseProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { afterEach, expect, it, vi } from 'vitest';
import type { TurnEvent } from '../src/model-client';
import { historicalProjectText } from '../test/project-fixtures';
import { scriptedClient } from '../test/scripted-client';
import { runModelCase } from './run-model-case';
import type { ToolShape } from './tool-shapes';

const load = historicalProjectText;

const evaluation: ModelEvaluationCase = {
  name: 'Visits title',
  project: 'visits.studio.json',
  request: 'Title this Library traffic',
  selected: 'chrome:title',
  tags: ['text'],
  expect: { pointers: { '/spec/chrome/title': 'Library traffic' } },
};

const done: TurnEvent = {
  type: 'done',
  stop: 'end',
  native: { provider: 'openai', message: { role: 'assistant', content: 'Done' } },
};

const usage: TurnEvent = { type: 'usage', inputTokens: 30, outputTokens: 4, costUsd: 0.01 };

const calls: Record<ToolShape, { name: string; input: unknown }> = {
  named: { name: 'text_set', input: { key: 'title', text: 'Library traffic' } },
  area: {
    name: 'text',
    input: { operation: 'text.set', input: { key: 'title', text: 'Library traffic' } },
  },
  patch: {
    name: 'patch_spec',
    input: { patches: [{ pointer: '/chrome/title', value: 'Library traffic' }] },
  },
};

const fixture = historicalProjectText('visits.studio.json');

const keepChartEvaluation: ModelEvaluationCase = {
  name: 'Keep chart',
  project: 'visits.studio.json',
  request: 'Keep this chart',
  expect: { unchanged: true },
  tags: ['cannot'],
};

const endTurn: TurnEvent = {
  type: 'done',
  stop: 'end',
  native: { provider: 'openai', message: { role: 'assistant' } },
};

afterEach(() => vi.useRealTimers());

it.each(['named', 'area', 'patch'] as const)(
  'changes the complete project through the %s tool shape',
  async (shape) => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const client = scriptedClient([
      [{ type: 'toolCall', id: 'call-1', ...calls[shape] }, usage, done],
      [usage, done],
    ]);
    const before = parseProject(load(evaluation.project));
    const project = { ...before, spec: { ...before.spec, chrome: { title: 'Library traffic' } } };
    expect(await runModelCase(evaluation, { client, model: 'eval-model' }, shape, load)).toEqual({
      name: evaluation.name,
      pass: true,
      broken: false,
      firstChangeMs: 0,
      costUsd: 0.02,
      failures: [],
      project,
    });
    const names = client.requests[0].tools.map((tool) => tool.name);
    const expectedNames =
      shape === 'named'
        ? assistantTools().map((tool) => tool.name)
        : shape === 'patch'
          ? ['patch_spec']
          : [...new Set(assistantTools().map((tool) => tool.operation.split('.')[0]))];
    expect(names).toEqual([...expectedNames, 'compute_rows', 'suggest_text', 'compare_values']);
    expect(client.requests[1].messages.at(-1)).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'call-1',
            name: calls[shape].name,
            content: shape === 'patch' ? 'Edit the JSON' : 'Set the title to “Library traffic”',
            isError: false,
          },
        ],
      },
    });
  },
);

it('keeps deterministic ids across calls and supplies the current project to the next operation', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const client = scriptedClient([
    [
      {
        type: 'toolCall',
        id: 'a',
        name: 'annotation_add',
        input: { draft: { kind: 'text', axis: 'y', x: 'February', y: '550', text: 'Peak' } },
      },
      {
        type: 'toolCall',
        id: 'b',
        name: 'annotation_update',
        input: { ref: 'annotation:id-1', changes: { x: 'January', y: '420', text: 'Opening' } },
      },
      done,
    ],
    [done],
  ]);
  const before = parseProject(load(evaluation.project));
  if ('type' in before.spec) throw new Error('The visits fixture must be a chart.');
  const expected = {
    ...before,
    spec: {
      ...before.spec,
      annotations: [
        ...(before.spec.annotations ?? []),
        { id: 'id-1', type: 'text', x: 'January', y: 420, text: 'Opening' },
      ],
    },
  };
  const changed = await runModelCase(
    {
      ...evaluation,
      expect: {
        pointers: {
          '/spec/annotations/1': {
            id: 'id-1',
            type: 'text',
            x: 'January',
            y: 420,
            text: 'Opening',
          },
        },
      },
    },
    { client, model: 'eval-model' },
    'named',
    load,
  );
  expect(changed).toEqual({
    name: evaluation.name,
    pass: true,
    broken: false,
    firstChangeMs: 0,
    costUsd: null,
    failures: [],
    project: expected,
  });
});

it('reports a validated map whose missing geography object fails the real compiler as broken', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  // Deliberately authored missing object tests compiler failure after spec validation succeeds.
  const spec = {
    type: 'map',
    geo: {
      features: {
        type: 'Topology',
        objects: {
          countries: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [1, 0],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      objectKey: 'missing',
    },
    data: parseProject(load(evaluation.project)).spec.data,
    encoding: {
      key: { field: 'Month', type: 'nominal' },
      color: { field: 'Visits', type: 'quantitative' },
    },
  };
  const client = scriptedClient([
    [
      {
        type: 'toolCall',
        id: 'patch',
        name: 'patch_spec',
        input: { patches: [{ pointer: '', value: spec }] },
      },
      done,
    ],
    [done],
  ]);
  const before = parseProject(load(evaluation.project));
  expect(
    await runModelCase(
      { ...evaluation, expect: { pointers: { '/chartType': 'map', '/spec': spec } } },
      { client, model: 'eval-model' },
      'patch',
      load,
    ),
  ).toEqual({
    name: evaluation.name,
    pass: false,
    broken: true,
    firstChangeMs: 0,
    costUsd: null,
    failures: [
      'OpenChart could not compile the final spec: Geographic object "missing" is missing from the topology.',
    ],
    project: { ...before, chartType: 'map', spec },
  });
});

it('reports a wrong outcome even when the final chart compiles', async () => {
  const client = scriptedClient([[done]]);
  expect(await runModelCase(evaluation, { client, model: 'eval-model' }, 'named', load)).toEqual({
    name: evaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: null,
    costUsd: null,
    failures: ['/spec/chrome/title: expected "Library traffic", got "Library visits"'],
    project: parseProject(load(evaluation.project)),
  });
});

it.each([
  null,
  {},
  { operation: 'unknown', input: {} },
  { operation: 'legend.setShown', input: { choice: 'off' } },
])('refuses malformed or cross-area calls %j without changing the project', async (input) => {
  const call: TurnEvent = { type: 'toolCall', id: 'bad', name: 'text', input };
  const client = scriptedClient([
    [call, endTurn],
    [call, endTurn],
    [call, endTurn],
  ]);
  expect(
    await runModelCase(keepChartEvaluation, { client, model: 'eval-model' }, 'area', () => fixture),
  ).toEqual({
    name: keepChartEvaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: null,
    costUsd: null,
    failures: ['text: Unknown tool. Call one of the tools in this request.'],
    project: parseProject(fixture),
  });
});

it('sends the operation schemas inside each area and preserves context, selected part and native messages', async () => {
  const selected = { ...keepChartEvaluation, selected: 'chrome:title' };
  const client = scriptedClient([
    [
      {
        type: 'toolCall',
        id: 'text',
        name: 'text',
        input: { operation: 'text.set', input: { key: 'title', text: 'Library visits' } },
      },
      endTurn,
    ],
    [endTurn],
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
        content: `${keepChartEvaluation.request}\n\n${renderContext(buildAssistantContext(parseProject(fixture), { sendRows: true, selected: { kind: 'chrome', key: 'title' } }))}`,
      },
    },
    endTurn.native,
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
    [call, endTurn],
    [call, endTurn],
    [call, endTurn],
  ]);
  expect(
    await runModelCase(
      keepChartEvaluation,
      { client, model: 'eval-model' },
      'patch',
      () => fixture,
    ),
  ).toEqual({
    name: keepChartEvaluation.name,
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
] as const)(
  'reports $stop endings even with an unchanged expectation',
  async ({ stop, failure }) => {
    const client = scriptedClient([[{ ...endTurn, stop }]]);
    expect(
      await runModelCase(
        keepChartEvaluation,
        { client, model: 'eval-model' },
        'named',
        () => fixture,
      ),
    ).toEqual({
      name: keepChartEvaluation.name,
      pass: false,
      broken: false,
      firstChangeMs: null,
      costUsd: null,
      failures: [failure],
      project: parseProject(fixture),
    });
  },
);

it('compiles a table using the table compiler', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const client = scriptedClient([
    [
      { type: 'toolCall', id: 'table', name: 'chartType_choose', input: { type: 'table' } },
      endTurn,
    ],
    [endTurn],
  ]);
  const changed = await runModelCase(
    {
      ...keepChartEvaluation,
      expect: {
        pointers: { '/spec/type': 'table', '/chartType': 'table' },
        alsoChanges: [
          '/spec/annotations',
          '/spec/mark',
          '/spec/encoding',
          '/spec/mobileLayout',
          '/spec/pagination',
          '/spec/search',
          '/spec/columns',
          '/sourceColumns',
          '/tableSettings',
        ],
      },
    },
    { client, model: 'eval-model' },
    'named',
    () => fixture,
  );
  // The table keeps the chart's design for the way back, without its rows.
  const { data: _rows, fields: _fields, ...design } = chartOf(parseProject(fixture).spec)!;
  expect(changed).toEqual({
    name: keepChartEvaluation.name,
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
      tableSettings: { chart: design },
      spec: {
        type: 'table',
        mobileLayout: 'scroll',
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
    [call, { type: 'usage', inputTokens: 1, outputTokens: 1, costUsd: 0.01 }, endTurn],
    [call, { type: 'usage', inputTokens: 2, outputTokens: 1 }, endTurn],
    [endTurn],
  ]);
  const client = {
    ...scripted,
    async *streamTurn(...args: Parameters<typeof scripted.streamTurn>) {
      vi.advanceTimersByTime(25);
      yield* scripted.streamTurn(...args);
    },
  };
  expect(
    await runModelCase(
      keepChartEvaluation,
      { client, model: 'eval-model' },
      'named',
      () => fixture,
    ),
  ).toEqual({
    name: keepChartEvaluation.name,
    pass: true,
    broken: false,
    firstChangeMs: 25,
    costUsd: null,
    failures: [],
    project: parseProject(fixture),
  });
});
