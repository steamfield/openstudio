import { type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { CompositionError } from '../composition';
import { chartOf } from '../spec-kind';
import { deriveType } from './derive';

// The gallery would replace the authored transform or encoding under test.
const spec = {
  mark: 'line',
  data: dataTable([
    { id: 'a', category: 'North', date: '2024-01-01', series: 'A', value: 12, other: 3, size: 5 },
    { id: 'b', category: 'South', date: '2024-02-01', series: 'B', value: 20, other: 7, size: 9 },
  ]).rows,
  fields: { id: { type: 'text', role: 'identity' } },
  encoding: {
    x: { field: 'date', type: 'temporal', format: '%Y', axis: { title: 'Date' } },
    y: { field: 'value', type: 'quantitative', format: ',.0f', axis: { title: 'Value' } },
    key: { field: 'id', type: 'nominal' },
  },
  transform: [{ filter: { field: 'value', gt: 0 } }],
  chrome: { title: 'Observations' },
  theme: clarity,
  watermark: false,
  animation: false,
} satisfies ChartSpec;
const viewport = { width: 640, height: 480, onWarn: () => {} };

import { dataTable } from '../../test/generate/tables-custom';
import { pointBehaviors } from './points';

describe('Correlation', () => {
  it('Scatter builds, validates, compiles and derives with its full assignment', () => {
    const chart = chartOf(
      pointBehaviors.point.build(spec, {
        x: ['other'],
        y: ['value'],
        size: ['size'],
        groupBy: ['series'],
      }),
    );
    expect(chart).toBeDefined();
    if (!chart) throw new Error('Expected a chart');
    expect(chart.mark).toEqual('point');
    expect(chart.encoding).toEqual({
      x: { field: 'other', type: 'quantitative' },
      y: spec.encoding.y,
      size: { field: 'size', type: 'quantitative' },
      color: { field: 'series', type: 'nominal' },
      key: spec.encoding.key,
    });
    expect([
      chart.data,
      chart.fields,
      chart.chrome,
      chart.theme,
      chart.watermark,
      chart.animation,
      chart.transform,
    ]).toEqual([
      spec.data,
      spec.fields,
      spec.chrome,
      spec.theme,
      spec.watermark,
      spec.animation,
      spec.transform,
    ]);
    expect(validateSpec(chart).errors).toEqual([]);
    expect(compileChart(chart, viewport).marks.length).toBeGreaterThan(0);
    expect(deriveType(chart)).toBe('point');
  });
  it('Scatter permits omitted optional Size and Group by and repeated numeric coordinates', () => {
    const repeated: ChartSpec = {
      ...spec,
      encoding: {
        ...spec.encoding,
        size: { field: 'size', type: 'quantitative' },
        color: { field: 'series', type: 'nominal' },
      },
      data: [spec.data[0], { ...spec.data[1], other: 3, value: 12 }],
    };
    const chart = chartOf(pointBehaviors.point.build(repeated, { x: ['other'], y: ['value'] }));
    expect(chart?.encoding).toEqual({
      x: { field: 'other', type: 'quantitative' },
      y: spec.encoding.y,
      key: spec.encoding.key,
    });
  });
  it('Scatter plots need Y', () => {
    expect(() => pointBehaviors.point.build(spec, { x: ['other'] })).toThrow(
      new CompositionError('Scatter plots need Y.'),
    );
  });
});
