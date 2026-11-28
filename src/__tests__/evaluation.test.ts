import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { type EvaluationCase, runEvaluationCase } from '../core/evaluation/run';

const EVALUATION = path.join(import.meta.dirname, '../core/evaluation');
const CASES = path.join(EVALUATION, 'cases');

function readCase(file: string): EvaluationCase {
  return JSON.parse(readFileSync(path.join(CASES, file), 'utf8'));
}

function loadFixture(file: string): string {
  const fixtureRoot = file.startsWith('v1/') ? import.meta.dirname : EVALUATION;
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
    pointer: '/spec/mark',
    expected: 'line',
    actual: 'bar',
  });
});
