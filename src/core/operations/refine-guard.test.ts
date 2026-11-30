/** Guarded settings refuse types that do not declare them. */
import { expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';

const cases = [
  [
    'axis.setTitle',
    { axis: 'x', title: 'T' },
    'pie',
    'bar',
    'Axis title does not apply to a pie chart.',
  ],
  [
    'axis.setShown',
    { axis: 'x', shown: false },
    'donut',
    'bar',
    'Axis visibility does not apply to a donut chart.',
  ],
  [
    'axis.setFormat',
    { axis: 'x', format: '.1f' },
    'election-donut',
    'bar',
    'Axis format does not apply to an election donut chart.',
  ],
  [
    'axis.setZeroBaseline',
    { axis: 'x', choice: 'true' },
    'pie',
    'bar',
    'Zero baseline does not apply to a pie chart.',
  ],
  [
    'labels.setEndpointLabels',
    { choice: 'on' },
    'bar',
    'line',
    'Endpoint labeling does not apply to a bar chart.',
  ],
  [
    'labels.setDataLabels',
    { choice: 'all' },
    'line',
    'bar',
    'Value labeling does not apply to a line chart.',
  ],
  [
    'mark.setAreaComparison',
    { choice: 'overlap' },
    'line',
    'area',
    'Area comparison does not apply to a line chart.',
  ],
  [
    'sorting.setCategoryOrder',
    { axis: 'y', choice: 'ascending' },
    'point',
    'bar',
    'Category sorting does not apply to a scatter plot.',
  ],
] as const;
it.each(cases)('%s refuses %s on %s', (name, input, refused, _allowed, message) => {
  expect(run(refineProject(refused), name, input)).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});
it.each(cases)('%s applies on a declaring type', (name, input, _refused, allowed) => {
  expect(run(refineProject(allowed), name, input).ok).toBe(true);
});
