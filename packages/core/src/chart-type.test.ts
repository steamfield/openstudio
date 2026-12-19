import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { chartProject } from '../test/generate/charts';
import { CHART_TYPE_LABELS, deriveChartType } from './chart-type';
import { isSupported, type SupportedSpec } from './spec-kind';

function sample(id: string): SupportedSpec {
  const spec = referencePatterns.find((pattern) => pattern.id === id)?.spec;
  if (!spec || !isSupported(spec)) throw new Error(`No supported sample "${id}".`);
  return spec;
}

const revenueSpec = chartProject('stacked-area', { refine: 0 }).spec;

describe('chart type', () => {
  it.each([
    ['line', 'line'],
    ['ranking', 'bar'],
    ['composition', 'stacked-area'],
    ['distribution', 'dot'],
    ['change', 'range'],
    ['map', 'map'],
    ['table', 'table'],
    ['narrative', 'line'],
    ['relationship', 'point'],
    ['small-multiples', 'split-bars'],
    ['record', 'column'],
  ])('derives the %s sample as %s', (id, type) => {
    expect(deriveChartType(sample(id))).toBe(type);
  });

  it('derives every composition mark, including point marks written as objects', () => {
    for (const [mark, type] of [
      ['bar', 'stacked-column'],
      ['line', 'line'],
      ['area', 'stacked-area'],
      ['point', 'point'],
      ['lollipop', 'lollipop'],
      ['range', 'range'],
      ['histogram', 'histogram'],
    ] as const)
      expect(deriveChartType({ ...revenueSpec, mark } as ChartSpec)).toBe(type);
    expect(deriveChartType({ ...revenueSpec, mark: { type: 'beeswarm' } } as ChartSpec)).toBe(
      'point',
    );
    expect(deriveChartType({ ...revenueSpec, mark: 'circle' } as ChartSpec)).toBe('point');
  });

  it('derives pie, donut and an unknown mark', () => {
    expect(deriveChartType({ ...revenueSpec, mark: 'arc' } as ChartSpec)).toBe('pie');
    expect(deriveChartType({ ...revenueSpec, mark: { type: 'arc' } } as ChartSpec)).toBe('pie');
    expect(
      deriveChartType({ ...revenueSpec, mark: { type: 'arc', innerRadius: 0.6 } } as ChartSpec),
    ).toBe('donut');
    expect(deriveChartType({ ...revenueSpec, mark: 'rect' } as ChartSpec)).toBe('custom');
  });

  it('labels every chart type for the library', () => {
    expect(CHART_TYPE_LABELS).toEqual({
      bar: 'Bar chart',
      'stacked-bar': 'Stacked bar chart',
      'grouped-bar': 'Grouped bar chart',
      'split-bars': 'Split bar chart',
      dot: 'Dot plot',
      column: 'Column chart',
      'stacked-column': 'Stacked column chart',
      'grouped-column': 'Grouped column chart',
      'stacked-area': 'Stacked area chart',
      pie: 'Pie chart',
      donut: 'Donut chart',
      'election-donut': 'Election donut chart',
      line: 'Line chart',
      area: 'Area chart',
      point: 'Scatter plot',
      lollipop: 'Lollipop chart',
      range: 'Range chart',
      histogram: 'Histogram',
      table: 'Table',
      map: 'Map',
      choropleth: 'Choropleth map',
      symbolMap: 'Symbol map',
      custom: 'Custom chart',
    });
  });
});
