import { type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { CompositionError, RepeatedObservationsError } from '../composition';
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
import { partBehaviors } from './parts';

describe('Parts of a whole', () => {
  it.each(['pie', 'donut'] as const)(
    '%s builds, validates, compiles and derives with its full assignment',
    (id) => {
      const chart = chartOf(
        partBehaviors[id].build(spec, { labels: ['category'], values: ['value'] }),
      );
      expect(chart).toBeDefined();
      if (!chart) throw new Error('Expected a chart');
      expect(chart.mark).toEqual(id === 'pie' ? 'arc' : { type: 'arc', innerRadius: 0.6 });
      expect(chart.encoding).toEqual({
        color: { field: 'category', type: 'nominal' },
        theta: spec.encoding.y,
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
      expect(deriveType(chart)).toBe(id);
    },
  );
  it('Pie charts need Labels', () => {
    expect(() => partBehaviors.pie.build(spec, { values: ['value'] })).toThrow(
      new CompositionError('Pie charts need Labels.'),
    );
  });
  it.each(['pie', 'donut'] as const)(
    '%s refuses repeated labels even when another field differs',
    (id) => {
      const repeated = {
        ...spec,
        data: [spec.data[0], { ...spec.data[1], category: spec.data[0].category }],
      };
      expect(() =>
        partBehaviors[id].build(repeated, { labels: ['category'], values: ['value'] }),
      ).toThrow(new RepeatedObservationsError(1, ['category'], 'value'));
    },
  );
  it('pie uses newly assigned Values without the previous measure settings', () => {
    const chart = chartOf(
      partBehaviors.pie.build(spec, { labels: ['category'], values: ['other'] }),
    );
    expect(chart?.encoding).toEqual({
      color: { field: 'category', type: 'nominal' },
      theta: { field: 'other', type: 'quantitative' },
      key: spec.encoding.key,
    });
  });
  it('donut uses newly assigned Values without the previous measure settings', () => {
    const chart = chartOf(
      partBehaviors.donut.build(spec, { labels: ['category'], values: ['other'] }),
    );
    expect(chart?.encoding).toEqual({
      color: { field: 'category', type: 'nominal' },
      theta: { field: 'other', type: 'quantitative' },
      key: spec.encoding.key,
    });
  });
});

it('builds and compiles an election donut in party order', () => {
  const parties = [
    { party: 'A', seats: 220 },
    { party: 'B', seats: 100 },
    { party: 'C', seats: 60 },
    { party: 'D', seats: 35 },
    { party: 'E', seats: 20 },
  ];
  // Inference needs the original channels before the gallery assigns fields.
  const input = {
    mark: 'arc',
    data: parties,
    encoding: {
      theta: { field: 'seats', type: 'quantitative' },
      color: { field: 'party', type: 'nominal' },
    },
  } satisfies ChartSpec;
  const chart = chartOf(
    partBehaviors['election-donut'].build(input, { labels: ['party'], values: ['seats'] }),
  );
  if (!chart) throw new Error('Expected a chart');
  expect(chart.mark).toEqual({
    type: 'arc',
    innerRadius: 0.6,
    startAngle: -Math.PI / 2,
    endAngle: Math.PI / 2,
  });
  expect(chart.encoding).toEqual({
    color: { field: 'party', type: 'nominal' },
    theta: { field: 'seats', type: 'quantitative' },
  });
  expect(chart.data).toEqual(parties);
  expect(validateSpec(chart).errors).toEqual([]);
  expect(compileChart(chart, viewport).marks).toHaveLength(5);
  expect(deriveType(chart)).toBe('election-donut');
});
