import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  checkedEncoding,
  withAreaComparison,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../../../core/operations/refine-chart-spec';
import { revenueSpec } from '../../../samples/patterns';
import {
  AREA_COMPARISON_OPTIONS,
  areaComparisonValue,
  CATEGORY_ORDER_OPTIONS,
  categoryOrderValue,
  DATA_LABEL_OPTIONS,
  dataLabelsValue,
  ENDPOINT_LABEL_OPTIONS,
  endpointLabelsValue,
  markSectionTitle,
  ZERO_BASELINE_OPTIONS,
  zeroBaselineValue,
} from './chart-options';

function withLabels(endpointLabels: ChartSpec['endpointLabels']): ChartSpec {
  return { ...revenueSpec, endpointLabels };
}

const measure: EncodingChannel = { field: 'revenue', type: 'quantitative' };
const category: EncodingChannel = { field: 'company', type: 'nominal' };

describe('refine chart options', () => {
  it('labels each choice in the prototype wording', () => {
    expect(ENDPOINT_LABEL_OPTIONS.map((option) => option.label)).toEqual([
      'Automatic',
      'Shown',
      'Hidden · use legend',
    ]);
    expect(DATA_LABEL_OPTIONS.map((option) => option.label)).toEqual([
      'Automatic',
      'Hidden',
      'All values',
      'Endpoints',
    ]);
    expect(ZERO_BASELINE_OPTIONS.map((option) => option.label)).toEqual([
      'Automatic for this chart',
      'Include zero',
      'Fit the observations',
    ]);
    expect(CATEGORY_ORDER_OPTIONS.map((option) => option.value)).toEqual([
      'source',
      'ascending',
      'descending',
      'custom',
    ]);
    expect(AREA_COMPARISON_OPTIONS.map((option) => option.label)).toEqual([
      'Stacked totals',
      'Share of total',
      'Overlapping series',
    ]);
  });

  it.each<[ChartSpec['endpointLabels'], string]>([
    [false, 'off'],
    [true, 'on'],
    [{ show: false }, 'off'],
    [{ show: true }, 'on'],
    [{ format: '$,.0f' }, 'auto'],
    [undefined, 'auto'],
  ])('reads endpoint labels %j as %s', (labels, choice) => {
    expect(endpointLabelsValue(withLabels(labels))).toBe(choice);
  });

  it('keeps the endpoint label format when hiding or restoring them', () => {
    const hidden = withEndpointLabels(revenueSpec, 'off');
    expect(hidden.endpointLabels).toEqual({ format: '$,.0f', show: false });
    expect(endpointLabelsValue(hidden)).toBe('off');
    expect(withEndpointLabels(hidden, 'auto').endpointLabels).toEqual({ format: '$,.0f' });
    expect(endpointLabelsValue(withEndpointLabels(withLabels(false), 'on'))).toBe('on');
  });

  it('hides data labels with false and keeps the other label fields', () => {
    const labelled: ChartSpec = { ...revenueSpec, labels: { format: ',.0f', density: 'auto' } };
    expect(withDataLabels(labelled, 'none').labels).toBe(false);
    expect(dataLabelsValue(withDataLabels(labelled, 'none'))).toBe('none');
    expect(withDataLabels(labelled, 'all').labels).toEqual({ format: ',.0f', density: 'all' });
    expect(dataLabelsValue(labelled)).toBe('auto');
    expect(dataLabelsValue({ ...revenueSpec, labels: { density: 'endpoints' } })).toBe('endpoints');
  });

  it('leaves the zero baseline automatic unless it is chosen', () => {
    expect(zeroBaselineValue(measure)).toBe('auto');
    const included = withZeroBaseline(measure, 'true');
    expect(included.scale?.zero).toBe(true);
    expect(zeroBaselineValue(included)).toBe('true');
    expect(zeroBaselineValue(withZeroBaseline(measure, 'false'))).toBe('false');
    expect(withZeroBaseline(included, 'auto').scale?.zero).toBeUndefined();
  });

  it('writes source order as null and reads an authored order as custom', () => {
    expect(categoryOrderValue(category)).toBe('source');
    expect(withCategoryOrder(category, 'source').sort).toBeNull();
    expect(categoryOrderValue(withCategoryOrder(category, 'descending'))).toBe('descending');
    expect(categoryOrderValue({ ...category, sort: ['Meta', 'Apple'] })).toBe('custom');
  });

  it('writes overlapping areas as a null stack', () => {
    const area = { ...revenueSpec, mark: 'area' } as ChartSpec;
    expect(withAreaComparison(area, 'overlap').y?.stack).toBeNull();
    const overlapping = { ...area, encoding: withAreaComparison(area, 'overlap') } as ChartSpec;
    expect(areaComparisonValue(overlapping)).toBe('overlap');
    const share = { ...area, encoding: withAreaComparison(area, 'normalize') } as ChartSpec;
    expect(areaComparisonValue(share)).toBe('normalize');
    expect(areaComparisonValue(area)).toBe('zero');
  });

  it('refuses an encoding that leaves several observations per category and series', () => {
    const { color: _, ...uncolored } = revenueSpec.encoding;
    expect(() => checkedEncoding(revenueSpec, uncolored)).toThrow(
      '6 categories repeat. Choose fields that tell them apart, or set a Summary on the Data step.',
    );
  });

  it('accepts an encoding change that keeps the fields', () => {
    const titled = {
      ...revenueSpec.encoding,
      y: { ...revenueSpec.encoding.y, axis: { title: 'Revenue' } },
    } as ChartSpec['encoding'];
    expect(checkedEncoding(revenueSpec, titled).encoding).toEqual(titled);
  });

  it.each([
    ['bar', 'Bars'],
    ['line', 'Lines'],
    ['area', 'Areas'],
    ['point', 'Points'],
    ['lollipop', 'Lollipops'],
    ['range', 'Intervals'],
    ['histogram', 'Histogram'],
    ['arc', 'Slices'],
    ['rule', 'Marks'],
  ])('titles the %s mark section %s', (mark, title) => {
    expect(markSectionTitle({ ...revenueSpec, mark } as ChartSpec)).toBe(title);
    expect(markSectionTitle({ ...revenueSpec, mark: { type: mark } } as ChartSpec)).toBe(title);
  });
});
