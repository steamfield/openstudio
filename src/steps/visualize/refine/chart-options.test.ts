import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { checkedEncoding } from '../../../core/operations/refine-chart-spec';
import { revenueSpec } from '../../../samples/patterns';
import {
  AREA_COMPARISON_OPTIONS,
  CATEGORY_ORDER_OPTIONS,
  DATA_LABEL_OPTIONS,
  ENDPOINT_LABEL_OPTIONS,
  markSectionTitle,
  ZERO_BASELINE_OPTIONS,
} from './chart-options';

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
