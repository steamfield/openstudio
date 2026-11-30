import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { type ChartSpec, isChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { barBehaviors } from './bars';

const input: ChartSpec = {
  mark: 'line',
  data: [
    { region: 'West', start: 1, end: 3 },
    { region: 'East', start: 2, end: 4 },
  ],
  encoding: {
    x: { field: 'end', type: 'ordinal', axis: { title: 'End' } },
    y: { field: 'start', type: 'quantitative' },
  },
};

describe('family builds', () => {
  it('can import both families directly', () => {
    for (const family of ['bars', 'columns']) {
      expect(
        execFileSync('bun', ['-e', `import './src/chart-types/${family}'`], {
          cwd: path.resolve(import.meta.dirname, '../..'),
          encoding: 'utf8',
        }),
      ).toBe('');
    }
  });

  it('uses a numeric field previously encoded as ordinal for a range endpoint', () => {
    const built = barBehaviors.range.build(input, {
      labels: ['region'],
      values: ['start'],
      end: ['end'],
    });
    if (!isChartSpec(built)) throw new Error('Expected a chart');
    expect(built.encoding.x2).toEqual({
      field: 'end',
      type: 'quantitative',
      axis: { title: 'End' },
    });
  });
});
