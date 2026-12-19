import type { DataRow } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { filteredPublication, rates } from '../test/fixtures/phase-3-projects';
import { chartColumns, publishedSentence, shippedData } from './shipped-data';
import { isSupported } from './spec-kind';

const columnsBySample: Record<string, string[]> = {
  line: ['year', 'revenue', 'company'],
  ranking: ['population', 'country'],
  composition: ['year', 'energy', 'source'],
  distribution: ['income', 'region'],
  change: ['country', 'y2000', 'y2023'],
  map: ['id', 'gdp'],
  table: ['ticker', 'name', 'price', 'ytdChange', 'sector', 'trend'],
  narrative: ['year', 'revenue', 'company'],
  relationship: ['country', 'spending', 'lifeExpectancy', 'population', 'group'],
  'small-multiples': ['share', 'source', 'country'],
  record: ['year', 'anomaly'],
};

it.each(referencePatterns)('finds the fields read by the $id sample', ({ id, spec }) => {
  if (!isSupported(spec)) throw new Error(`Sample ${id} is outside Studio's supported types.`);
  expect([...chartColumns(spec)].sort()).toEqual([...columnsBySample[id]].sort());
});

it('includes tooltip fields and inputs to chart transforms', () => {
  const spec = {
    ...rates,
    encoding: { ...rates.encoding, tooltip: [{ field: 'Revenue', type: 'quantitative' as const }] },
    transform: [{ filter: { field: 'Region', equal: 'North' } }],
  };
  expect([...chartColumns(spec)].sort()).toEqual(['Company', 'Rate', 'Region', 'Revenue', 'Year']);
});

it('ships only chart columns from the filtered rows and withholds unplotted fields', () => {
  expect(shippedData(filteredPublication())).toEqual({
    columns: ['Year', 'Rate'],
    offerableColumns: ['Year', 'Rate', 'Region', 'Note'],
    rows: [
      { Year: '2023', Rate: 0.2 },
      { Year: '2025', Rate: 0.3 },
    ],
    withheld: ['Region', 'Note'],
    getTheData: null,
  });
});

it('keeps prepared-row order and excludes identity even from explicit column lists', () => {
  const project = filteredPublication();
  expect(
    shippedData({
      ...project,
      published: { columns: ['Rate', '_rowId', 'Year'], getTheData: ['Region', '_rowId', 'Note'] },
    }),
  ).toEqual({
    columns: ['Year', 'Rate'],
    offerableColumns: ['Year', 'Rate', 'Region', 'Note'],
    rows: [
      { Year: '2023', Rate: 0.2 },
      { Year: '2025', Rate: 0.3 },
    ],
    withheld: ['Region', 'Note'],
    getTheData: {
      columns: ['Region', 'Note'],
      rows: [
        { Region: 'North', Note: 'Estimate' },
        { Region: 'North', Note: 'Final' },
      ],
    },
  });
});

it.each([
  {
    columns: ['Rate'],
    withheld: [],
    row: { Rate: 0.3 },
    count: 1,
    text: 'the Rate column, 1 row.',
  },
  {
    columns: ['Year', 'Rate'],
    withheld: ['Note'],
    row: { Year: '2024', Rate: 0.3 },
    count: 10,
    text: 'the Year and Rate columns, 10 rows. The Note column stays in this project.',
  },
  {
    columns: ['Year', 'Rate', 'Region'],
    withheld: ['Note', 'Source'],
    row: { Year: '2024', Rate: 0.3, Region: 'North' },
    count: 10,
    text: 'the Year, Rate and Region columns, 10 rows. The Note and Source columns stay in this project.',
  },
])('describes the publication as “$text”', ({ columns, withheld, row, count, text }) => {
  const rows: DataRow[] = Array.from({ length: count }, () => row as DataRow);
  expect(
    publishedSentence({
      columns,
      offerableColumns: [...columns, ...withheld],
      rows,
      withheld,
      getTheData: null,
    }),
  ).toEqual({
    lead: 'What leaves with the chart:',
    text,
  });
});

it('describes offered columns separately from those staying in the project', () => {
  const project = filteredPublication();
  expect(
    publishedSentence(
      shippedData({
        ...project,
        published: { columns: 'chart', getTheData: ['Year', 'Region'] },
      }),
    ),
  ).toEqual({
    lead: 'What leaves with the chart:',
    text: 'the Year and Rate columns, 2 rows. The Note column stays in this project. Get the data also offers the Region column.',
  });
});

it('ships chart columns and rows when a transform key is unknown', () => {
  const project = filteredPublication();
  const spec = { ...project.spec, transform: JSON.parse('[{"sample":3}]') };
  expect(chartColumns(spec)).toEqual(['Year', 'Rate']);
  expect(shippedData({ ...project, spec })).toEqual({
    columns: ['Year', 'Rate'],
    offerableColumns: ['Year', 'Rate', 'Region', 'Note'],
    rows: [
      { Year: '2023', Rate: 0.2 },
      { Year: '2025', Rate: 0.3 },
    ],
    withheld: ['Region', 'Note'],
    getTheData: null,
  });
});
