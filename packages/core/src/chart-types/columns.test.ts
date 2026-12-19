import { type ChartSpec, isChartSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { CompositionError, RepeatedObservationsError } from '../composition';
import { deriveType } from './derive';
import { chartTypeDef } from './registry';
import { markOf } from './shape';
import type { ColumnAssignment, GalleryTypeId } from './types';

// The gallery would replace the authored transform or encoding under test.
const input: ChartSpec = {
  mark: 'bar',
  data: dataTable([
    { id: 'a', region: 'West', group: 'A', amount: 12 },
    { id: 'b', region: 'East', group: 'B', amount: 8 },
  ]).rows,
  fields: { id: { type: 'text', role: 'identity' } },
  chrome: { title: 'Regional totals' },
  theme: { colors: { background: '#ffffff' } },
  watermark: false,
  animation: 'fluid',
  transform: [{ filter: { field: 'amount', gte: 0 } }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    x: { field: 'region', type: 'nominal', axis: { title: 'Region' } },
    y: { field: 'amount', type: 'quantitative', format: '.1f' },
  },
};
const labels = { field: 'region', type: 'nominal', axis: { title: 'Region' } };
const values = { field: 'amount', type: 'quantitative', format: '.1f' };
const key = { field: 'id', type: 'nominal' };
const group = { field: 'group', type: 'nominal' } as const;
const basic = { labels: ['region'], values: ['amount'] };
const grouped = { ...basic, groupBy: ['group'] };
const rows: [GalleryTypeId, ColumnAssignment, object][] = [
  ['column', basic, { key, x: labels, y: values }],
  ['stacked-column', grouped, { key, x: labels, y: { ...values, stack: 'zero' }, color: group }],
  ['grouped-column', grouped, { key, x: labels, y: { ...values, stack: null }, color: group }],
];

describe('Columns', () => {
  it.each(rows)(
    '%s builds, validates, draws and derives to its own id',
    (id, assignment, encoding) => {
      const built = chartTypeDef(id)?.build(input, assignment);
      if (!built || !isChartSpec(built)) throw new Error(`Expected a chart for ${id}`);
      expect(markOf(built)).toBe('bar');
      expect(built.encoding).toEqual(encoding);
      expect({
        data: built.data,
        fields: built.fields,
        chrome: built.chrome,
        theme: built.theme,
        watermark: built.watermark,
        animation: built.animation,
        transform: built.transform,
      }).toEqual({
        data: input.data,
        fields: input.fields,
        chrome: input.chrome,
        theme: input.theme,
        watermark: input.watermark,
        animation: input.animation,
        transform: input.transform,
      });
      expect(validateSpec(built).errors).toEqual([]);
      expect(compileChart(built, { width: 640, height: 480 }).marks.length).toBeGreaterThan(0);
      expect(deriveType(built)).toBe(id);
    },
  );

  it('Stacked column charts need Group by.', () => {
    expect(() => chartTypeDef('stacked-column')?.build(input, basic)).toThrow(
      new CompositionError('Stacked column charts need Group by.'),
    );
  });

  it('keeps a date Labels field temporal', () => {
    const dated: ChartSpec = {
      ...input,
      data: dataTable([
        { id: 'a', date: '2024-01-01', amount: 12 },
        { id: 'b', date: '2024-02-01', amount: 8 },
      ]).rows,
    };
    const built = chartTypeDef('column')?.build(dated, { labels: ['date'], values: ['amount'] });
    if (!built || !isChartSpec(built)) throw new Error('Expected a chart');
    expect(built.encoding.x).toEqual({ field: 'date', type: 'temporal' });
    expect(deriveType(built)).toBe('column');
  });

  it.each(rows)('%s refuses repeated category and series observations', (id, assignment) => {
    const repeated: ChartSpec = { ...input, data: [input.data[0], input.data[0]] };
    const build = () => chartTypeDef(id)?.build(repeated, assignment);
    expect(build).toThrow(CompositionError);
    expect(build).toThrow(
      new RepeatedObservationsError(
        1,
        id === 'column' ? ['region'] : ['region', 'group'],
        'amount',
      ),
    );
  });

  it('grouped columns show repeated labels when the series differ', () => {
    const repeated: ChartSpec = {
      ...input,
      data: dataTable([
        { id: 'a', region: 'West', group: 'A', amount: 12 },
        { id: 'b', region: 'West', group: 'B', amount: 8 },
      ]).rows,
    };
    const result = chartTypeDef('grouped-column')?.build(repeated, grouped);
    expect(result && deriveType(result)).toBe('grouped-column');
  });

  it('clears channels and stacking from an incompatible previous chart', () => {
    const previous: ChartSpec = {
      ...input,
      encoding: {
        ...input.encoding,
        y: { ...input.encoding.y, stack: 'zero' },
        color: group,
        column: group,
        x2: { field: 'amount', type: 'quantitative' },
      },
    };
    const result = chartTypeDef('column')?.build(previous, basic);
    if (!result || !isChartSpec(result)) throw new Error('Expected a chart');
    expect(result.encoding).toEqual({ key, x: labels, y: values });
  });
});
