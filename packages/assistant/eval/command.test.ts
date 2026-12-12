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
// Historical model-case JSON is the CLI input; its exact names, project and request are checked below.
const evaluation = parseModelCase(
  JSON.parse(readFileSync(new URL('model-cases/revenue-title.json', root), 'utf8')),
);
const done: TurnEvent = { type: 'done', stop: 'end', native: { provider: 'openai', message: {} } };

it.each([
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
    output:
      'Use --provider <id> --model <id> --shape named|area|patch [--base-url <url>] [--cases <glob> relative to model-cases/].\n',
  },
])('exits 1 with the complete safe diagnostic for $args', async ({ args, key, output }) => {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const status = await runEvaluationCommand(args, {
    key,
    createClient: async () => {
      throw new Error('No provider should be constructed.');
    },
    cases: () => [evaluation],
    load: () => '',
    write: (text) => stdout.push(text),
    error: (text) => stderr.push(text),
  });
  expect({ status, stdout, stderr }).toEqual({ status: 1, stdout: [], stderr: [output.trimEnd()] });
});

it.each([
  {
    args: [],
    key: '',
    error: 'Set OPENSTUDIO_EVAL_KEY to the provider key before running eval:assistant.',
  },
  {
    args: [
      '--cases',
      'revenue-title.json',
      '--provider',
      'custom',
      '--model',
      'fake-model',
      '--shape',
      'named',
    ],
    key: fakeKey,
    error: 'A custom endpoint needs --base-url <url>.',
  },
])('loads the CLI and routes its diagnostic for $args to stderr', ({ args, key, error }) => {
  const child = spawnSync('bun', [fileURLToPath(new URL('./cli.ts', import.meta.url)), ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, OPENSTUDIO_EVAL_KEY: key },
    cwd: '/tmp',
  });
  expect({
    status: child.status,
    stdout: child.stdout,
    stderr: child.stderr,
    error: child.error,
  }).toEqual({ status: 1, stdout: '', stderr: `${error}\n`, error: undefined });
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
  const errors: string[] = [];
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
      error: (text) => errors.push(text),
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
  const errors: string[] = [];

  const status = await runEvaluationCommand(args, {
    key: fakeKey,
    createClient: async () => client,
    cases: () => [
      { ...evaluation, name: fakeKey },
      { ...evaluation, name: 'Second case' },
    ],
    load: (file) => readFileSync(new URL(`fixtures/${file}`, root), 'utf8'),
    write: (text) => output.push(text),
    error: (text) => errors.push(text),
  });
  expect({ status, output }).toEqual({
    status: 1,
    output: [
      'Success: 0/2\nBroken charts: 0/2\nMedian time to first change: n/a\nCost: unavailable (reported subtotal $0.000000)\nFAIL [redacted]: openai auth: Rejected [redacted]\nFAIL [redacted]: /spec/chrome/title: expected "Annual revenue", got "Amazon pulls away from its peers"\nFAIL Second case: openai auth: Rejected [redacted]\nFAIL Second case: /spec/chrome/title: expected "Annual revenue", got "Amazon pulls away from its peers"',
    ],
  });
});

it('reports fixture setup failures with their key redacted', async () => {
  const output: string[] = [];
  const errors: string[] = [];
  const status = await runEvaluationCommand(args, {
    key: fakeKey,
    createClient: async () => scriptedClient([]),
    cases: () => [evaluation],
    load: () => {
      throw new Error(`Unreadable ${fakeKey}`);
    },
    write: (text) => output.push(text),
    error: (text) => errors.push(text),
  });
  expect({ status, output, errors }).toEqual({
    status: 1,
    output: [],
    errors: ['Unreadable [redacted]'],
  });
});

it('refuses an empty case glob before constructing a provider client', async () => {
  const output: string[] = [];
  const errors: string[] = [];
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
    error: (text) => errors.push(text),
  });
  expect({ status, output, errors }).toEqual({
    status: 1,
    output: [],
    errors: ['No model cases matched.'],
  });
});
