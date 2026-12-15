import type { SequenceSpec } from '@opendata-ai/openchart-core';
import { chartProject } from './charts';
import { dataTable } from './tables-custom';

/** Monthly comparison from plan 29, imported and assigned through the editor's operations. */
export function monthlyRates() {
  const rows = [51, 49, 47, 42, 45, 51, 52, 53, 54, 56, 57, 58].flatMap((value, i) =>
    ['South', 'North', 'West'].map((Region, index) => ({
      Date: `2024-${String(i + 1).padStart(2, '0')}-01`,
      Region,
      Rate: value + [70, 0, -35][index],
    })),
  );
  return chartProject('line', {
    refine: 0,
    table: dataTable(rows, {
      roles: { labels: ['Date'], values: ['Rate'], groupBy: ['Region'] },
      text: { title: 'Monthly rates' },
    }),
  });
}
export function springSequence(): SequenceSpec {
  return {
    version: 1,
    start: 'visible',
    intro: { style: 'draw', durationMs: 1200 },
    annotations: [
      { id: 'spring', type: 'range', x1: '2024-03-01', x2: '2024-06-01', label: 'Spring' },
      {
        id: 'low',
        type: 'text',
        text: 'April low',
        point: {
          and: [
            { field: 'Region', equal: 'North' },
            { field: 'Date', equal: '2024-04-01' },
          ],
        },
      },
    ],
    steps: [
      {
        id: 'band',
        name: 'Mark spring',
        atMs: 3000,
        durationMs: 400,
        spec: { annotations: [{ ref: 'spring' }] },
      },
      {
        id: 'focus',
        name: 'Only North',
        atMs: 5000,
        durationMs: 800,
        spec: {
          transform: [{ filter: { field: 'Region', equal: 'North' } }],
          encoding: {
            y: { scale: { domain: 'filtered', zero: false, nice: false } },
          },
          annotations: [{ ref: 'spring' }],
        },
      },
      {
        id: 'zoom',
        name: 'Zoom to spring',
        atMs: 7000,
        durationMs: 1000,
        spec: {
          transform: [{ filter: { field: 'Region', equal: 'North' } }],
          encoding: {
            x: { scale: { domain: ['2024-03-01', '2024-06-01'] } },
            y: { scale: { domain: 'filtered', zero: false, nice: false } },
          },
          annotations: [{ ref: 'spring' }, { ref: 'low' }],
        },
      },
      {
        id: 'return',
        name: 'Return to chart',
        atMs: 10000,
        durationMs: 900,
        spec: {},
      },
    ],
  };
}
