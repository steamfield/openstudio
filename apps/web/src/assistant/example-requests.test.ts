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
it('skips school years and campus identifiers when choosing a real measure', () => {
  expect(
    exampleRequests({
      ...summary,
      columns: [
        { name: 'school_year', type: 'integer', sampleValues: [2025] },
        { name: 'campus_id', type: 'integer', sampleValues: [123] },
        ...summary.columns,
      ],
    }),
  ).toEqual([
    'Rent each year from 2005 to 2025',
    'Rent by State in 2025',
    'Change in Rent from 2005 to 2025 for each State',
  ]);
});
it('offers no measure examples when all numeric columns are identifiers or date parts', () => {
  expect(
    exampleRequests({
      ...summary,
      columns: [
        { name: 'campus_id', type: 'integer', sampleValues: [123] },
        { name: 'school_year', type: 'integer', sampleValues: [2025] },
        { name: 'county_fips', type: 'integer', sampleValues: [17] },
        { name: 'State', type: 'text', sampleValues: ['Texas'] },
      ],
    }),
  ).toEqual([]);
});
it.each([
  ['national', ['Rent each year from 2005 to 2025']],
  [
    'state',
    [
      'Rent each year from 2005 to 2025',
      'Rent by state in 2025',
      'Change in Rent from 2005 to 2025 for each state',
    ],
  ],
  ['global', ['Rent each year from 2005 to 2025']],
  ['world', ['Rent each year from 2005 to 2025']],
  ['international', ['Rent each year from 2005 to 2025']],
  ['Texas', ['Rent each year from 2005 to 2025']],
  ['country', ['Rent each year from 2005 to 2025']],
  [
    'multi-country',
    [
      'Rent each year from 2005 to 2025',
      'Rent by country in 2025',
      'Change in Rent from 2005 to 2025 for each country',
    ],
  ],
])('uses comparable units rather than coverage areas for %s', (geographicScope, expected) => {
  expect(exampleRequests({ ...summary, geographicScope, columns: [summary.columns[2]] })).toEqual(
    expected,
  );
});
it.each([
  'DECIMAL(12,2)',
  'smallint',
  'tinyint',
  'hugeint',
  'ubigint',
  'uinteger',
  'real',
  'float4',
  'float8',
  'numeric',
])('recognizes the numeric base type %s', (type) => {
  expect(
    exampleRequests({ ...summary, columns: [summary.columns[1], { ...summary.columns[2], type }] }),
  ).toEqual([
    'Rent each year from 2005 to 2025',
    'Rent by State in 2025',
    'Change in Rent from 2005 to 2025 for each State',
  ]);
});

it('recognizes a VARCHAR(64) dimension without a geographic fallback', () => {
  expect(
    exampleRequests({
      ...summary,
      geographicScope: undefined,
      columns: [{ ...summary.columns[1], type: 'VARCHAR(64)' }, summary.columns[2]],
    }),
  ).toEqual([
    'Rent each year from 2005 to 2025',
    'Rent by State in 2025',
    'Change in Rent from 2005 to 2025 for each State',
  ]);
});

it('uses readable identifiers and skips text year columns in a one-year catalog entry', () => {
  expect(
    exampleRequests({
      ...summary,
      period: '2024',
      periodYears: [2024, 2024],
      columns: [
        { name: 'year', type: 'text', sampleValues: ['2024'] },
        { name: 'state_name', type: 'text', sampleValues: ['Hawaii'] },
        { name: 'median_household_income', type: 'integer', sampleValues: [100745] },
      ],
    }),
  ).toEqual(['Median household income by State name in 2024']);
});
