/** Covers area tool enforcement and partial metrics after unexpected stream failures. */
import { readFileSync } from 'node:fs';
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
  request: 'Keep the source',
  expect: { unchanged: true },
  tags: ['cannot'],
};
const done: TurnEvent = { type: 'done', stop: 'end', native: { provider: 'openai', message: {} } };
afterEach(() => vi.useRealTimers());

it.each([
  {
    name: 'text',
    input: '{"bad":',
    tool: 'text_set',
    message: "Invalid JSON arguments. Send one JSON object that matches the tool's input schema.",
  },
  {
    name: 'text_set',
    input: { key: 'title', text: 'Named bypass' },
    tool: 'text_set',
    message: 'Unknown tool. Call one of the tools in this request.',
  },
])('refuses area call $name with the correct failure', async ({ name, input, tool, message }) => {
  const call: TurnEvent = { type: 'toolCall', id: 'area', name, input };
  const client = scriptedClient([[call, done], [call, done], [call, done], [done]]);
  expect(
    await runModelCase(evaluation, { client, model: 'eval-model' }, 'area', () => fixture),
  ).toEqual({
    name: evaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: null,
    costUsd: null,
    failures: [`${tool}: ${message}`],
    project: parseProject(fixture),
  });
});

it('keeps latency and cost when a later turn unexpectedly fails', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const scripted = scriptedClient([
    [
      { type: 'toolCall', id: 'title', name: 'text_set', input: { key: 'title', text: 'Changed' } },
      { type: 'usage', inputTokens: 2, outputTokens: 1, costUsd: 0.02 },
      done,
    ],
  ]);
  const client = {
    ...scripted,
    async *streamTurn(...args: Parameters<typeof scripted.streamTurn>) {
      vi.advanceTimersByTime(25);
      if (scripted.requests.length) throw new Error('Second turn failed');
      yield* scripted.streamTurn(...args);
    },
  };
  const before = parseProject(fixture);
  expect(
    await runModelCase(
      { ...evaluation, expect: { pointers: { '/spec/chrome/title': 'Changed' } } },
      { client, model: 'eval-model' },
      'named',
      () => fixture,
    ),
  ).toEqual({
    name: evaluation.name,
    pass: false,
    broken: false,
    firstChangeMs: 25,
    costUsd: 0.02,
    failures: ['Second turn failed'],
    project: { ...before, spec: { ...before.spec, chrome: { title: 'Changed' } } },
  });
});
