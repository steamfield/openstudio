/** Exercises headless model replies with scripted streams and real core operations and compilers. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assistantTools } from '@openstudio/core/assistant/tools';
import type { ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import { parseProject } from '@openstudio/core/project';
import { afterEach, expect, it, vi } from 'vitest';
import type { TurnEvent } from '../src/model-client';
import { scriptedClient } from '../test/scripted-client';
import { runModelCase } from './run-model-case';
import type { ToolShape } from './tool-shapes';

const fixtures = new URL('../../core/src/evaluation/fixtures/', import.meta.url);
const load = (file: string) => readFileSync(fileURLToPath(new URL(file, fixtures)), 'utf8');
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

afterEach(() => vi.useRealTimers());

it.each([
  'named',
  'area',
  'patch',
] as const)('changes the complete project through the %s tool shape', async (shape) => {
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
  expect(names).toEqual([...expectedNames, 'compute_rows', 'suggest_text']);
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
});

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
    { ...evaluation, expect: { pointers: { '/spec/annotations/1/id': 'id-1' } } },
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
    encoding: { key: { field: 'Month' }, color: { field: 'Visits', type: 'quantitative' } },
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
      { ...evaluation, expect: { pointers: { '/spec/type': 'map' } } },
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
