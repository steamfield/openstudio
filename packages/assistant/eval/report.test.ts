/** Checks aggregate statistics and complete failure reporting. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, it } from 'vitest';
import { formatReport } from './report';

it('uses the median of changed cases, sums cost, and prints every failure', () => {
  const project = chartProject('bar');
  const cases = [
    {
      name: 'slow',
      pass: true,
      broken: false,
      firstChangeMs: 100,
      costUsd: 0.01,
      failures: [],
      project,
    },
    {
      name: 'fast',
      pass: true,
      broken: false,
      firstChangeMs: 10,
      costUsd: 0.02,
      failures: [],
      project,
    },
    {
      name: 'broken',
      pass: false,
      broken: true,
      firstChangeMs: null,
      costUsd: 0,
      failures: ['wrong title', 'compile failed'],
      project,
    },
  ];
  expect(formatReport(cases)).toBe(
    'Success: 2/3\nBroken charts: 1/3\nMedian time to first change: 55.0 ms\nCost: $0.030000\nFAIL broken: wrong title\nFAIL broken: compile failed',
  );
});
