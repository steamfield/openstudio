/** Readers preserve authored Refine settings. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import {
  withAreaComparison,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../operations/refine-chart-spec';
import {
  areaComparisonValue,
  categoryOrderValue,
  dataLabelsValue,
  endpointLabelsValue,
  zeroBaselineValue,
} from './readers';

function withLabels(endpointLabels: ChartSpec['endpointLabels']): ChartSpec {
  return { ...revenueSpec, endpointLabels };
}
const measure: EncodingChannel = { field: 'revenue', type: 'quantitative' };
const category: EncodingChannel = { field: 'company', type: 'nominal' };
describe('Refine readers', () => {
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
});
