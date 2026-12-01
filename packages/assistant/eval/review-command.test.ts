/** Reviews explicit models, custom endpoints, setup diagnostics and unexpected reply failures. */
import { readFileSync } from 'node:fs';
import type { ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import { afterEach, expect, it, vi } from 'vitest';
import type { TurnEvent } from '../src/model-client';
import { scriptedClient } from '../test/scripted-client';
import { runEvaluationCommand } from './command';
import { formatReport } from './report';

const key = 'made-up-review-key';
const args = ['--provider', 'openai', '--model', 'explicit-model', '--shape', 'named'];
const evaluation: ModelEvaluationCase = {
  name: 'Keep chart',
  project: 'visits.studio.json',
  request: 'Keep this chart',
  expect: { unchanged: true },
  tags: ['cannot'],
};
const load = () =>
  readFileSync(
    new URL('../../core/src/evaluation/fixtures/visits.studio.json', import.meta.url),
    'utf8',
  );
const done: TurnEvent = { type: 'done', stop: 'end', native: { provider: 'openai', message: {} } };
afterEach(() => vi.useRealTimers());

it.each([
  { provider: 'custom', extra: [], message: 'A custom endpoint needs --base-url <url>.' },
  {
    provider: 'openai',
    extra: ['--base-url', 'https://example.invalid/v1'],
    message: '--base-url is only supported with --provider custom.',
  },
])('refuses an invalid base URL configuration for $provider', async ({
  provider,
  extra,
  message,
}) => {
  const stdout: string[] = [],
    stderr: string[] = [];
  const status = await runEvaluationCommand(
    ['--provider', provider, '--model', 'x', '--shape', 'named', ...extra],
    {
      key,
      cases: () => [evaluation],
      load,
      createClient: async () => {
        throw new Error('Provider factory must not run.');
      },
      write: (text) => stdout.push(text),
      error: (text) => stderr.push(text),
    },
  );
  expect({ status, stdout, stderr }).toEqual({ status: 1, stdout: [], stderr: [message] });
});

it('passes custom base URLs and the explicit model without mutating a frozen client', async () => {
  const client = Object.freeze(scriptedClient([[done]], 'custom'));
  const stdout: string[] = [],
    stderr: string[] = [];
  const status = await runEvaluationCommand(
    [
      '--provider',
      'custom',
      '--model',
      'explicit-model',
      '--shape',
      'named',
      '--base-url',
      'https://example.invalid/v1',
    ],
    {
      key,
      cases: () => [evaluation],
      load,
      createClient: async (provider, options) => {
        expect({ provider, options }).toEqual({
          provider: 'custom',
          options: { key, baseUrl: 'https://example.invalid/v1' },
        });
        return client;
      },
      write: (text) => stdout.push(text),
      error: (text) => stderr.push(text),
    },
  );
  expect({
    status,
    stdout,
    stderr,
    models: client.requests.map((request) => request.model),
  }).toEqual({
    status: 0,
    stdout: [
      'Success: 1/1\nBroken charts: 0/1\nMedian time to first change: n/a\nCost: unavailable (reported subtotal $0.000000)',
    ],
    stderr: [],
    models: ['explicit-model'],
  });
});

it('reports unexpected stream failure details with the key redacted and metrics retained', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const scripted = scriptedClient([
    [
      {
        type: 'toolCall',
        id: 'title',
        name: 'text_set',
        input: { key: 'title', text: 'Library visits' },
      },
      { type: 'usage', inputTokens: 1, outputTokens: 1, costUsd: 0.03 },
      done,
    ],
  ]);
  const client = {
    ...scripted,
    async *streamTurn(...parameters: Parameters<typeof scripted.streamTurn>) {
      vi.advanceTimersByTime(25);
      if (scripted.requests.length) throw new Error(`Unexpected ${key}`);
      yield* scripted.streamTurn(...parameters);
    },
  };
  const stdout: string[] = [],
    stderr: string[] = [];
  const status = await runEvaluationCommand(args, {
    key,
    cases: () => [evaluation],
    load,
    createClient: async () => client,
    write: (text) => stdout.push(text),
    error: (text) => stderr.push(text),
  });
  expect({ status, stdout, stderr }).toEqual({
    status: 1,
    stdout: [
      'Success: 0/1\nBroken charts: 0/1\nMedian time to first change: 25.0 ms\nCost: $0.030000\nFAIL Keep chart: Unexpected [redacted]',
    ],
    stderr: [],
  });
});

it('prints each case name once when a core comparison already includes it', () => {
  expect(
    formatReport([
      {
        name: 'Keep chart',
        pass: false,
        broken: false,
        firstChangeMs: null,
        costUsd: null,
        failures: ['Keep chart: Could not read fixture "missing". Unreadable'],
      },
    ]),
  ).toBe(
    'Success: 0/1\nBroken charts: 0/1\nMedian time to first change: n/a\nCost: unavailable (reported subtotal $0.000000)\nFAIL Keep chart: Could not read fixture "missing". Unreadable',
  );
});
