import { type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { CompositionError, RepeatedObservationsError } from '../composition';
import { chartOf } from '../spec-kind';
import { deriveType } from './derive';
import { lineBehaviors } from './lines';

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

describe('Lines and areas', () => {
  it.each([
    ['line', 'line', undefined],
    ['area', 'area', null],
    ['stacked-area', 'area', 'zero'],
  ] as const)(
    '%s builds, validates, compiles and derives with its full assignment',
    (id, mark, stack) => {
      const built = lineBehaviors[id].build(spec, {
        labels: ['date'],
        values: ['value'],
        groupBy: ['series'],
      });
      const chart = chartOf(built);
      expect(chart).toBeDefined();
      if (!chart) throw new Error('Expected a chart');
      expect(chart.mark).toEqual(mark);
      expect(chart.encoding).toEqual({
        x: spec.encoding.x,
        y: { ...spec.encoding.y, ...(stack !== undefined ? { stack } : {}) },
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
      expect(deriveType(chart)).toBe(id);
    },
  );
  it('Line with a text Labels is ordinal; with a date Labels temporal', () => {
    const text = chartOf(
      lineBehaviors.line.build(spec, { labels: ['category'], values: ['value'] }),
    );
    const date = chartOf(lineBehaviors.line.build(spec, { labels: ['date'], values: ['value'] }));
    expect(text?.encoding.x).toEqual({ field: 'category', type: 'ordinal' });
    expect(date?.encoding.x).toEqual(spec.encoding.x);
  });
  it('Area without Group by does not write stack', () => {
    const chart = chartOf(lineBehaviors.area.build(spec, { labels: ['date'], values: ['value'] }));
    expect(chart?.encoding.y).toEqual(spec.encoding.y);
  });
  it('Stacked area charts need Group by', () => {
    expect(() =>
      lineBehaviors['stacked-area'].build(spec, { labels: ['date'], values: ['value'] }),
    ).toThrow(new CompositionError('Stacked area charts need Group by.'));
  });
  it('refuses repeated labels and accepts unique label and series pairs', () => {
    const repeated = {
      ...spec,
      data: [spec.data[0], { ...spec.data[1], date: spec.data[0].date }],
    };
    expect(() =>
      lineBehaviors.line.build(repeated, { labels: ['date'], values: ['value'] }),
    ).toThrow(new RepeatedObservationsError(1, ['date'], 'value'));
    expect(() =>
      lineBehaviors.line.build(repeated, {
        labels: ['date'],
        values: ['value'],
        groupBy: ['series'],
      }),
    ).not.toThrow();
  });
  it.each(['line', 'area', 'stacked-area'] as const)(
    '%s refuses duplicate label and series pairs, but accepts distinct pairs',
    (id) => {
      const duplicate = {
        ...spec,
        data: [
          spec.data[0],
          { ...spec.data[1], date: spec.data[0].date, series: spec.data[0].series },
        ],
      };
      const unique = {
        ...duplicate,
        data: [duplicate.data[0], { ...duplicate.data[1], series: 'B' }],
      };
      const assignment = { labels: ['date'], values: ['value'], groupBy: ['series'] };
      expect(() => lineBehaviors[id].build(duplicate, assignment)).toThrow(
        new RepeatedObservationsError(1, ['date', 'series'], 'value'),
      );
      expect(() => lineBehaviors[id].build(unique, assignment)).not.toThrow();
    },
  );
  it('uses transformed observations when checking repeats', () => {
    const filtered = {
      ...spec,
      data: [spec.data[0], { ...spec.data[1], date: spec.data[0].date, value: 0 }],
    };
    expect(() =>
      lineBehaviors.line.build(filtered, { labels: ['date'], values: ['value'] }),
    ).not.toThrow();
  });
  it.each(['line', 'area'] as const)(
    '%s clears a previous Group by and uses the newly assigned Values',
    (id) => {
      const previous: ChartSpec = {
        ...spec,
        encoding: { ...spec.encoding, color: { field: 'series', type: 'nominal' } },
      };
      const chart = chartOf(
        lineBehaviors[id].build(previous, { labels: ['date'], values: ['other'] }),
      );
      expect(chart?.encoding).toEqual({
        x: spec.encoding.x,
        y: { field: 'other', type: 'quantitative' },
        key: spec.encoding.key,
      });
    },
  );
  it.each(['line', 'area', 'stacked-area'] as const)(
    '%s uses ordinal Labels for both text and numbers',
    (id) => {
      const assignment = { values: ['value'], groupBy: ['series'] };
      const text = chartOf(lineBehaviors[id].build(spec, { ...assignment, labels: ['category'] }));
      const numeric = chartOf(lineBehaviors[id].build(spec, { ...assignment, labels: ['other'] }));
      expect([text?.encoding.x, numeric?.encoding.x]).toEqual([
        { field: 'category', type: 'ordinal' },
        { field: 'other', type: 'ordinal' },
      ]);
    },
  );
});

describe('switching from stacked area', () => {
  it.each(['line', 'area'] as const)(
    '%s clears stacking while keeping the measure format',
    (id) => {
      // Inference needs the original channels before the gallery assigns fields.
      const stacked: ChartSpec = {
        mark: 'area',
        data: dataTable([{ year: '2024', series: 'A', value: 12 }]).rows,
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
    },
  );
});
