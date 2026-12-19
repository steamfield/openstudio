import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { type EvaluationCase, runEvaluationCase } from './run';

const EVALUATION = import.meta.dirname;
const CASES = path.join(EVALUATION, 'cases');

it('finds the evaluation cases it runs', () => {
  expect(readdirSync(CASES).filter((file) => file.endsWith('.json')).length).toBeGreaterThanOrEqual(
    14,
  );
});

function readCase(file: string): EvaluationCase {
  return JSON.parse(readFileSync(path.join(CASES, file), 'utf8'));
}

function loadFixture(file: string): string {
  const fixtureRoot = file.startsWith('v1/')
    ? path.join(import.meta.dirname, '../../test')
    : EVALUATION;
  return readFileSync(path.join(fixtureRoot, 'fixtures', file), 'utf8');
}

for (const file of readdirSync(CASES).sort()) {
  const testCase = readCase(file);
  it(testCase.name, () => {
    expect(runEvaluationCase(testCase, loadFixture)).toEqual({ pass: true });
  });
}

it('reports the differing pointer, expected value, and actual value', () => {
  const testCase: EvaluationCase = {
    ...readCase('revenue-to-bars.json'),
    expect: { pointers: { '/chartType': 'bar', '/spec/mark': 'line' } },
  };
  expect(runEvaluationCase(testCase, loadFixture)).toEqual({
    pass: false,
    pointer: '/chartType',
    expected: 'bar',
    actual: 'grouped-bar',
  });
});

const REVENUE = 'revenue.studio.json';
const CHOOSE_BARS = { name: 'chartType.choose', input: { type: 'grouped-bar' } } as const;
const COLOR_ACME = {
  name: 'colors.setSeriesColor',
  input: { ref: 'series:Acme', color: '#c0392b' },
} as const;
const BAD_COLOR = { ...COLOR_ACME, input: { ...COLOR_ACME.input, color: 42 } };
const MISSING_ACME = 'There is no Acme series in this chart.';

it.each([
  {
    name: 'Choose Bars',
    operation: CHOOSE_BARS,
    refused: MISSING_ACME,
    message: `Choose Bars: Expected refusal "${MISSING_ACME}", but the operations succeeded ("Change chart type to Grouped bar").`,
  },
  {
    name: 'Wrong refusal',
    operation: COLOR_ACME,
    refused: 'Acme is missing.',
    message: `Wrong refusal: Expected refusal "Acme is missing.", got refused "${MISSING_ACME}".`,
  },
  {
    name: 'Invalid color',
    operation: BAD_COLOR,
    refused: '“color” must be text.',
    message:
      'Invalid color: Expected refusal "“color” must be text.", got input "“color” must be text.".',
  },
])(
  '$name reports why the expected refusal did not match',
  ({ name, operation, refused, message }) => {
    const testCase: EvaluationCase = {
      name,
      project: REVENUE,
      operations: [operation],
      expect: { refused },
    };
    expect(runEvaluationCase(testCase, loadFixture)).toStrictEqual({ pass: false, message });
  },
);

it.each([
  {
    name: 'Check chart type',
    operation: COLOR_ACME,
    expectation: { pointers: { '/chartType': 'line' } },
    message: `Check chart type: Expected the operations to succeed, got refused "${MISSING_ACME}".`,
  },
  {
    name: 'Match the expected project',
    operation: BAD_COLOR,
    expectation: { project: REVENUE },
    message:
      'Match the expected project: Expected the operations to succeed, got input "“color” must be text.".',
  },
])('$name reports the reason an operation failed', ({ name, operation, expectation, message }) => {
  const testCase: EvaluationCase = {
    name,
    project: REVENUE,
    operations: [operation],
    expect: expectation,
  };
  expect(runEvaluationCase(testCase, loadFixture)).toStrictEqual({ pass: false, message });
});

it('reports a key present only in the actual value', () => {
  const testCase: EvaluationCase = {
    name: 'Check the source row',
    project: REVENUE,
    operations: [],
    expect: { pointers: { '/source/0': { year: '2019-01-01', revenue: 280, company: 'Amazon' } } },
  };
  expect(runEvaluationCase(testCase, loadFixture)).toStrictEqual({
    pass: false,
    pointer: '/source/0/id',
    expected: undefined,
    actual: 'amazon_20190101',
  });
});

it.each([
  { action: 'reports', pointers: { '/notes': { 'Research ~/ sales': 42 } } },
  { action: 'reads', pointers: { '/notes/Research ~0~1 sales': 42 } },
] as const)('$action a pointer with escaped tildes and slashes', ({ pointers }) => {
  const testCase: EvaluationCase = {
    name: 'Check a project extension',
    project: REVENUE,
    operations: [],
    expect: { pointers },
  };
  const fixture = JSON.stringify({
    ...JSON.parse(loadFixture(REVENUE)),
    notes: { 'Research ~/ sales': 41 },
  });
  expect(runEvaluationCase(testCase, () => fixture)).toStrictEqual({
    pass: false,
    pointer: '/notes/Research ~0~1 sales',
    expected: 42,
    actual: 41,
  });
});

it('reads a non-index array segment as undefined', () => {
  const testCase: EvaluationCase = {
    name: 'Check array indexing',
    project: REVENUE,
    operations: [],
    expect: { pointers: { '/recipe/length': 0 } },
  };
  expect(runEvaluationCase(testCase, loadFixture)).toStrictEqual({
    pass: false,
    pointer: '/recipe/length',
    expected: 0,
    actual: undefined,
  });
});

it('reports an invalid pointer', () => {
  const testCase: EvaluationCase = {
    name: 'Check pointer syntax',
    project: REVENUE,
    operations: [],
    expect: { pointers: { '/spec/~2': 'bar' } },
  };
  expect(runEvaluationCase(testCase, loadFixture)).toStrictEqual({
    pass: false,
    message: 'Check pointer syntax: "/spec/~2" is not a JSON pointer.',
  });
});

it.each([
  { project: 'missing.studio.json', expectation: { pointers: { '/chartType': 'line' } } },
  { project: REVENUE, expectation: { project: 'missing.studio.json' } },
])('reports an unreadable fixture when starting with $project', ({ project, expectation }) => {
  const testCase: EvaluationCase = {
    name: 'Check fixture loading',
    project,
    operations: [],
    expect: expectation,
  };
  const load = (file: string) => {
    if (file === 'missing.studio.json') throw new Error('Fixture does not exist.');
    return loadFixture(file);
  };
  expect(runEvaluationCase(testCase, load)).toStrictEqual({
    pass: false,
    message:
      'Check fixture loading: Could not read fixture "missing.studio.json". Fixture does not exist.',
  });
});

it.each([
  {
    field: 'a non-string name',
    invalid: { name: 42 },
    message: 'Evaluation case: "name" must be a non-empty string.',
  },
  {
    field: 'a blank name',
    invalid: { name: ' ' },
    message: 'Evaluation case: "name" must be a non-empty string.',
  },
  {
    field: 'a non-string project',
    invalid: { project: 42 },
    message: 'Choose Bars: "project" must be a string.',
  },
  {
    field: 'non-array operations',
    invalid: { operations: {} },
    message: 'Choose Bars: "operations" must be an array.',
  },
  {
    field: 'a non-object expectation',
    invalid: { expect: null },
    message: 'Choose Bars: "expect" must be an object.',
  },
  {
    field: 'no expectation form',
    invalid: { expect: {} },
    message:
      'Choose Bars: "expect" must have exactly one of refused, pointers or project; found none.',
  },
  {
    field: 'multiple expectation forms',
    invalid: { expect: { refused: 'Acme is missing.', pointers: { '/chartType': 'bar' } } },
    message:
      'Choose Bars: "expect" must have exactly one of refused, pointers or project; found refused, pointers.',
  },
  {
    field: 'a non-string refusal',
    invalid: { expect: { refused: 42 } },
    message: 'Choose Bars: "expect.refused" must be a string.',
  },
  {
    field: 'a non-object pointer set',
    invalid: { expect: { pointers: ['/chartType'] } },
    message: 'Choose Bars: "expect.pointers" must be an object with at least one entry.',
  },
  {
    field: 'an empty pointer set',
    invalid: { expect: { pointers: {} } },
    message: 'Choose Bars: "expect.pointers" must be an object with at least one entry.',
  },
  {
    field: 'a non-string expected project',
    invalid: { expect: { project: 42 } },
    message: 'Choose Bars: "expect.project" must be a string.',
  },
])('rejects $field before reading any fixture', ({ invalid, message }) => {
  const testCase = {
    name: 'Choose Bars',
    project: REVENUE,
    operations: [CHOOSE_BARS],
    expect: { pointers: { '/chartType': 'bar' } },
    ...invalid,
  };
  const load = () => {
    throw new Error('An invalid evaluation case must not read a fixture.');
  };
  expect(runEvaluationCase(testCase, load)).toStrictEqual({ pass: false, message });
});
