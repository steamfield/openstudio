/** Axis summaries follow field kinds, authored bounds and drawn ticks. */

import { chartOf } from '@openstudio/core/spec-kind';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { axisSummary } from './axis-summary';

const ticks = { first: 0, last: 600, count: 4 };
test.each([
  [{ domainMin: 0, domainMax: 700 }, ticks, false, '0 to 700'],
  [{ domainMax: 700 }, ticks, false, '0 to 700'],
  [{}, { first: 0, last: 700, count: 8 }, false, '0 to 700, automatic'],
  [{}, undefined, false, 'Automatic'],
  [{}, ticks, true, 'Not applied'],
] as const)(
  'summarizes range %j with ticks %j and invalid %s as %s',
  (scale, drawn, invalid, expected) => {
    const chart = chartOf(
      authored('line', (chart) => {
        if (chart.encoding.y) chart.encoding.y.scale = { ...scale };
      }).spec,
    );
    if (!chart) throw new Error('Expected chart');
    expect(axisSummary(chart, 'y', drawn, invalid)).toBe(expected);
  },
);
test('names temporal axes', () => {
  const chart = chartOf(refineProject('line').spec);
  if (!chart) throw new Error('Expected chart');
  expect(axisSummary(chart, 'x', undefined, false)).toBe('Time axis');
});
test('summarizes categories in authored order even when the axis is hidden', () => {
  const chart = chartOf(
    authored('bar', (chart) => {
      if (chart.encoding.y) {
        chart.encoding.y.sort = ['Core', 'Beta', 'Acme'];
        chart.encoding.y.axis = false;
      }
    }).spec,
  );
  if (!chart) throw new Error('Expected chart');
  expect(axisSummary(chart, 'y', undefined, false)).toBe('Core to Acme');
});
test('summarizes a hidden quantitative scale', () => {
  const chart = chartOf(
    authored('line', (chart) => {
      if (chart.encoding.y) {
        chart.encoding.y.axis = false;
        chart.encoding.y.scale = { domainMin: 0, domainMax: 700 };
      }
    }).spec,
  );
  if (!chart) throw new Error('Expected chart');
  expect(axisSummary(chart, 'y', ticks, false)).toBe('0 to 700');
});

test('a percent format scales fractions while a suffix and whole percentages keep amounts', () => {
  const ranges = ['.1%', '.2p', 'percent', '.0f'].map((format) => {
    const chart = chartOf(
      authored('line', (chart) => {
        if (chart.encoding.y)
          chart.encoding.y.axis = { format, ...(format === '.0f' ? { labelSuffix: '%' } : {}) };
      }).spec,
    );
    if (!chart) throw new Error('Expected chart');
    return axisSummary(chart, 'y', { first: 0, last: 1, count: 6 }, false);
  });
  expect(ranges).toEqual([
    '0% to 100%, automatic',
    '0% to 100%, automatic',
    '0 to 1, automatic',
    '0 to 1, automatic',
  ]);
});
