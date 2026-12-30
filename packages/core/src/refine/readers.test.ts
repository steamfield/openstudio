/** Readers preserve authored Refine settings. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import {
  withDataLabels,
  withEndpointLabels,
  withZeroBaseline,
} from '../operations/refine-chart-spec';
import {
  authoredDomainOf,
  axisConfigOf,
  dataLabelsValue,
  endpointLabelsValue,
  stackOf,
  zeroBaselineValue,
} from './readers';

it.each<[EncodingChannel['scale'], { min?: number; max?: number } | undefined]>([
  [{ domainMin: 0 }, { min: 0 }],
  [{ domainMax: 100 }, { max: 100 }],
  [{ domain: [10, 90] }, { min: 10, max: 90 }],
  [
    { domain: [10, 90], domainMin: 0, domainMax: 100 },
    { min: 0, max: 100 },
  ],
  [{ domain: ['10', '90'] }, undefined],
  [
    { domain: [10, 90], domainMin: 0 },
    { min: 0, max: 90 },
  ],
  [{ domain: [10, 20, 90] }, undefined],
  [undefined, undefined],
])('reads authored numeric domain %j', (scale, expected) => {
  expect(authoredDomainOf({ field: 'value', type: 'quantitative', scale })).toEqual(expected);
});

it.each([undefined, null, false, { title: 'Value', grid: true }] as const)(
  'reads axis options %j',
  (axis) => {
    expect(axisConfigOf({ field: 'value', type: 'quantitative', axis })).toEqual(
      typeof axis === 'object' && axis ? axis : {},
    );
  },
);

function withLabels(endpointLabels: ChartSpec['endpointLabels']): ChartSpec {
  return { ...revenueSpec, endpointLabels };
}

it.each([
  [undefined, 'stacked'],
  [true, 'stacked'],
  ['zero', 'stacked'],
  ['center', 'stacked'],
  ['normalize', 'percent'],
  [null, 'grouped'],
  [false, 'grouped'],
  ['group', 'grouped'],
  ['overlay', 'grouped'],
] as const)('reads stack %s as %s', (stack, choice) => {
  expect(
    stackOf({
      mark: 'bar',
      data: [{ region: 'West', amount: 12 }],
      encoding: {
        x: { field: 'amount', type: 'quantitative', stack },
        y: { field: 'region', type: 'nominal' },
      },
    }),
  ).toBe(choice);
});

const measure: EncodingChannel = { field: 'revenue', type: 'quantitative' };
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

  it('hides data labels with density none and keeps the other label fields', () => {
    const labelled: ChartSpec = { ...revenueSpec, labels: { format: ',.0f', density: 'auto' } };
    expect(withDataLabels(labelled, 'none').labels).toEqual({ format: ',.0f', density: 'none' });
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
});
