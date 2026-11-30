import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { chartOf } from '../spec-kind';
import { lineBehaviors } from './lines';

describe('switching from stacked area', () => {
  it.each([
    'line',
    'area',
  ] as const)('%s clears stacking while keeping the measure format', (id) => {
    const stacked: ChartSpec = {
      mark: 'area',
      data: [{ year: '2024', series: 'A', value: 12 }],
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'value', type: 'quantitative', stack: 'zero', format: ',.0f' },
        color: { field: 'series', type: 'nominal' },
      },
    };
    const chart = chartOf(
      lineBehaviors[id].build(stacked, { labels: ['year'], values: ['value'] }),
    );
    expect(chart?.encoding.y).toEqual({ field: 'value', type: 'quantitative', format: ',.0f' });
  });
});
