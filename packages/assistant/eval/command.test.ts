/** Covers CLI exits, model selection, reporting and secret redaction without provider requests. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseModelCase } from '@openstudio/core/evaluation/model-case';
import { expect, it, vi } from 'vitest';
import { ProviderError, type TurnEvent } from '../src/model-client';
import { scriptedClient } from '../test/scripted-client';
import { runEvaluationCommand } from './command';

const fakeKey = 'fake-eval-key-never-output';
const args = ['--provider', 'openai', '--model', 'chosen-model', '--shape', 'named'];
const root = new URL('../../core/src/evaluation/', import.meta.url);
const evaluation = parseModelCase(
  JSON.parse(readFileSync(new URL('model-cases/revenue-title.json', root), 'utf8')),
);
const done: TurnEvent = { type: 'done', stop: 'end', native: { provider: 'openai', message: {} } };

it.each([
  {
    args: [],
    key: '',
    output: 'Set OPENSTUDIO_EVAL_KEY to the provider key before running eval:assistant.\n',
  },
  {
    args: ['--provider', 'other', '--model', 'x', '--shape', 'named'],
    key: fakeKey,
    output: 'Unknown provider "other". Choices: openrouter, openai, anthropic, gemini, custom.\n',
  },
  {
    args: ['--provider', 'openai', '--model', 'x', '--shape', 'other'],
    key: fakeKey,
    output: 'Unknown shape "other". Choices: named, area, patch.\n',
  },
  {
    args: ['--provider', fakeKey, '--model', 'x', '--shape', 'named'],
    key: fakeKey,
    output:
      'Unknown provider "[redacted]". Choices: openrouter, openai, anthropic, gemini, custom.\n',
  },
  {
    args: ['--provider', 'openai', '--shape', 'named'],
    key: fakeKey,
    output: 'Set --model <id> to the model to evaluate.\n',
  },
  {
    args: ['--unknown', 'value'],
    key: fakeKey,
    output: 'Use --provider <id> --model <id> --shape named|area|patch [--cases <glob>].\n',
  },
])('exits 1 with the complete safe diagnostic for $args', ({ args, key, output }) => {
  const child = spawnSync('bun', ['packages/assistant/eval/cli.ts', ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, OPENSTUDIO_EVAL_KEY: key },
  });
  expect({
    status: child.status,
    stdout: child.stdout,
    stderr: child.stderr,
    error: child.error,
  }).toEqual({ status: 1, stdout: output, stderr: '', error: undefined });
});

it('runs the filtered fixture through the selected model and prints the complete success report', async () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const client = scriptedClient([
    [
      {
        type: 'toolCall',
        id: 'title',
        name: 'text_set',
        input: { key: 'title', text: 'Annual revenue' },
      },
      { type: 'usage', inputTokens: 5, outputTokens: 3, costUsd: 0.01 },
      done,
    ],
    [{ type: 'usage', inputTokens: 6, outputTokens: 1, costUsd: 0.02 }, done],
  ]);
  const output: string[] = [];
  try {
    const status = await runEvaluationCommand([...args, '--cases', '*revenue-title.json'], {
      key: fakeKey,
      async createClient(provider, options) {
        expect({ provider, options }).toEqual({ provider: 'openai', options: { key: fakeKey } });
        return client;
      },
      cases(pattern) {
        expect(pattern).toBe('*revenue-title.json');
        return [evaluation];
      },
      load: (file) => readFileSync(fileURLToPath(new URL(`fixtures/${file}`, root)), 'utf8'),
      write: (text) => output.push(text),
    });
    expect({ status, output, models: client.requests.map((request) => request.model) }).toEqual({
      status: 0,
      output: [
        'Success: 1/1\nBroken charts: 0/1\nMedian time to first change: 0.0 ms\nCost: $0.030000',
      ],
      models: ['chosen-model', 'chosen-model'],
    });
  } finally {
    vi.useRealTimers();
  }
});

it('redacts the key from every failed case and provider diagnostic', async () => {
  const client = {
    ...scriptedClient([]),
    async *streamTurn() {
      yield { type: 'usage', inputTokens: 1, outputTokens: 0 } as const;
      throw new ProviderError('auth', 'openai', `Rejected ${fakeKey}`);
    },
  };
  const output: string[] = [];
  vi.stubEnv('OPENSTUDIO_EVAL_KEY', fakeKey);
  try {
    const status = await runEvaluationCommand(args, {
      key: process.env.OPENSTUDIO_EVAL_KEY,
      createClient: async () => client,
      cases: () => [
        { ...evaluation, name: fakeKey },
        { ...evaluation, name: 'Second case' },
      ],
      load: (file) => readFileSync(new URL(`fixtures/${file}`, root), 'utf8'),
      write: (text) => output.push(text),
    });
    expect({ status, output }).toEqual({
      status: 1,
      output: [
        'Success: 0/2\nBroken charts: 0/2\nMedian time to first change: n/a\nCost: unavailable (reported subtotal $0.000000)\nFAIL [redacted]: openai auth: Rejected [redacted]\nFAIL [redacted]: /spec/chrome/title: expected "Annual revenue", got "Amazon pulls away from its peers"\nFAIL Second case: openai auth: Rejected [redacted]\nFAIL Second case: /spec/chrome/title: expected "Annual revenue", got "Amazon pulls away from its peers"',
      ],
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it('names setup failures without writing their secret-bearing cause', async () => {
  const output: string[] = [];
  const status = await runEvaluationCommand(args, {
    key: fakeKey,
    createClient: async () => scriptedClient([]),
    cases: () => [evaluation],
    load: () => {
      throw new Error(`Unreadable ${fakeKey}`);
    },
    write: (text) => output.push(text),
  });
  expect({ status, output }).toEqual({
    status: 1,
    output: [
      'Success: 0/1\nBroken charts: 0/1\nMedian time to first change: n/a\nCost: unavailable (reported subtotal $0.000000)\nFAIL Revenue title: Evaluation could not complete.',
    ],
  });
});

it('refuses an empty case glob before constructing a provider client', async () => {
  const output: string[] = [];
  const status = await runEvaluationCommand(args, {
    key: fakeKey,
    createClient: async () => {
      throw new Error('A provider must not be constructed.');
    },
    cases: () => [],
    load: () => {
      throw new Error('No fixture should be read.');
    },
    write: (text) => output.push(text),
  });
  expect({ status, output }).toEqual({ status: 1, output: ['No model cases matched --cases.'] });
});
