import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { checkedEncoding } from '../../../core/operations/refine-chart-spec';
import { revenueSpec } from '../../../samples/patterns';
import {
  CATEGORY_ORDER_OPTIONS,
  ENDPOINT_LABEL_OPTIONS,
  LINE_STYLE_OPTIONS,
  PLACEMENT_OPTIONS,
  STACK_OPTIONS_AREAS,
  STACK_OPTIONS_BARS,
  ZERO_BASELINE_OPTIONS,
} from './chart-options';

describe('refine chart options', () => {
  it('labels each choice in the prototype wording', () => {
    expect(ENDPOINT_LABEL_OPTIONS.map((option) => option.label)).toEqual([
      'Automatic',
      'Shown',
      'Hidden · use legend',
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

  it('lists the mark and placement choices in board order', () => {
    expect(STACK_OPTIONS_BARS.map((option) => option.label)).toEqual([
      'Grouped',
      'Stacked',
      'Percent',
    ]);
    expect(STACK_OPTIONS_AREAS.map((option) => option.label)).toEqual([
      'Overlapping',
      'Stacked',
      'Percent',
    ]);
    expect(PLACEMENT_OPTIONS.map((option) => option.label)).toEqual([
      'Automatic',
      'Inside',
      'Outside',
    ]);
    expect(LINE_STYLE_OPTIONS.map((option) => option.label)).toEqual(['Solid', 'Dashed', 'Dotted']);
  });
});
