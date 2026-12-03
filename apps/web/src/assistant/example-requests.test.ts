/** Deterministic requests from realistic OpenData metadata, including sparse summaries. */
import { expect, it } from 'vitest';
import type { DatasetSummary } from '../opendata/client';
import { exampleRequests } from './example-requests';

const summary: DatasetSummary = {
  ref: 'hud/fair-market-rents',
  provider: 'hud',
  slug: 'fair-market-rents',
  name: 'HUD Fair Market Rents',
  agency: 'U.S. Department of Housing and Urban Development',
  rows: 203795,
  period: '2005–2025',
  periodYears: [2005, 2025],
  temporalGranularity: 'annual',
  geographicScope: 'State',
  limitations: [],
  views: [],
  columns: [
    { name: 'Year', type: 'integer', sampleValues: [2025] },
    { name: 'State', type: 'varchar', sampleValues: ['Texas'] },
    { name: 'Rent', type: 'DOUBLE', sampleValues: [1100] },
  ],
  pageUrl: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
};
it('offers time, group and change requests using the real measure and dimension', () => {
  expect(exampleRequests(summary)).toEqual([
    'Rent each year from 2005 to 2025',
    'Rent by State in 2025',
    'Change in Rent from 2005 to 2025 for each State',
  ]);
});
it('compares groups without inventing a period', () => {
  expect(exampleRequests({ ...summary, period: undefined, periodYears: undefined })).toEqual([
    'Rent by State',
  ]);
});
it.each([
  { columns: [] },
  { columns: [{ name: 'State', type: 'varchar', sampleValues: [] }] },
  { columns: [{ name: 'Unknown', type: 'unrecognized', sampleValues: [] }] },
])('offers no measure requests without a usable numeric column: %j', (fields) => {
  expect(exampleRequests({ ...summary, ...fields })).toEqual([]);
});
it('uses monthly grain and omits change without a group', () => {
  expect(
    exampleRequests({
      ...summary,
      geographicScope: undefined,
      temporalGranularity: 'monthly',
      columns: [summary.columns[2]],
    }),
  ).toEqual(['Rent each month from 2005 to 2025']);
});
it('uses available groups when years or granularity are missing and skips long requests', () => {
  expect(
    exampleRequests({ ...summary, periodYears: undefined, temporalGranularity: undefined }),
  ).toEqual(['Rent by State']);
  expect(exampleRequests({ ...summary, periodYears: [2025, 2025] })).toEqual([
    'Rent by State in 2025',
  ]);
  expect(
    exampleRequests({
      ...summary,
      columns: [{ name: 'x'.repeat(100), type: 'number', sampleValues: [] }],
    }),
  ).toEqual([]);
});
