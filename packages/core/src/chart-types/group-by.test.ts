/** Group by draws one series per value, including when the column holds dates or numbers. */

import { type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { groupChannel } from './build-base';
import { chartTypeDef } from './registry';
import type { GalleryTypeId } from './types';

const rows = dataTable([
  { place: 'A', year: '2024-01-01', value: 10 },
  { place: 'A', year: '2025-01-01', value: 18 },
  { place: 'B', year: '2024-01-01', value: 30 },
  { place: 'B', year: '2025-01-01', value: 50 },
]).rows;
// Inference needs the original channels before the gallery assigns fields.
const spec = {
  mark: 'bar',
  data: rows,
  encoding: {
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'place', type: 'nominal' },
  },
  theme: clarity,
} satisfies ChartSpec;

describe('Group by a date column', () => {
  it.each<GalleryTypeId>([
    'stacked-bar',
    'grouped-bar',
    'lollipop',
    'dot',
    'stacked-column',
    'grouped-column',
    'line',
    'area',
    'stacked-area',
  ])('%s builds one nominal series per year when each place and year is one row', (id) => {
    const def = chartTypeDef(id);
    if (!def) throw new Error(`Missing ${id}`);
    const built = def.build(spec, { labels: ['place'], values: ['value'], groupBy: ['year'] });
    expect('encoding' in built ? built.encoding.color : undefined).toEqual({
      field: 'year',
      type: 'nominal',
    });
  });

  it('still refuses a date Group by when a place and year repeat', () => {
    const def = chartTypeDef('stacked-bar');
    if (!def) throw new Error('Missing stacked-bar');
    expect(() =>
      def.build(
        { ...spec, data: [...rows, rows[0]] },
        { labels: ['place'], values: ['value'], groupBy: ['year'] },
      ),
    ).toThrow('1 category repeats. Sum them, average them, or show a table.');
  });
});

describe('groupChannel', () => {
  it('makes date and number columns nominal and keeps an ordinal channel ordinal', () => {
    expect(groupChannel(spec, 'year')).toEqual({ field: 'year', type: 'nominal' });
    expect(groupChannel(spec, 'value')).toEqual({ field: 'value', type: 'nominal' });
    const ordinal = {
      ...spec,
      encoding: { ...spec.encoding, color: { field: 'year', type: 'ordinal' } },
    } satisfies ChartSpec;
    expect(groupChannel(ordinal, 'year')).toEqual({ field: 'year', type: 'ordinal' });
  });
});
