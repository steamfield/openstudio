/** Inspector targets depend on the visible section and editable series rows. */

import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { expect, test } from 'vitest';
import { refineTargetOf } from './refine-target';

test('routes axes, named series and legend to their own sections', () => {
  const sections = ['axes', 'colors', 'legend'] as const;
  expect(refineTargetOf({ kind: 'axis', axis: 'x' }, revenueSpec, sections)).toEqual({
    section: 'axes',
    axis: 'x',
  });
  expect(refineTargetOf({ kind: 'series', name: 'Amazon' }, revenueSpec, sections)).toEqual({
    section: 'colors',
    series: 'Amazon',
  });
  expect(refineTargetOf({ kind: 'legend' }, revenueSpec, sections)).toEqual({ section: 'legend' });
});
test('more than twenty series marks Colors without a row', () => {
  const chart = chartOf(
    authored('line', (chart) => {
      chart.data = Array.from({ length: 21 }, (_, index) => ({
        company: `Series ${index}`,
        year: '2024-01-01',
        revenue: index + 1,
      }));
    }).spec,
  );
  if (!chart) throw new Error('Expected chart');
  expect(refineTargetOf({ kind: 'series', name: 'Series 0' }, chart, ['colors'])).toEqual({
    section: 'colors',
    series: null,
  });
});
test('a missing section or unselected part has no target', () => {
  expect(refineTargetOf({ kind: 'axis', axis: 'x' }, revenueSpec, ['colors'])).toBeNull();
  expect(refineTargetOf(null, revenueSpec, ['axes', 'colors', 'legend'])).toBeNull();
});
