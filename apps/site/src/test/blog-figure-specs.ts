/**
 * Specs for the blog figures' tests: one data set drawn as a line chart (a long
 * title that wraps at narrow widths), a bar chart, a column chart whose bars
 * take the palette's colors directly, and a table. Their titles differ, so a
 * test can tell which view is on screen.
 */
import type { VizSpec } from '@opendata-ai/openchart-core';
import { timeSeriesTable } from '@openstudio/core/test/generate/tables-series';

// Keep names, years and the table's asserted final values pinned; the other values are generated.
const companies = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta', 'Netflix'];
const finalValues = [80, 107, 134, 161, 188, 215];
const rows = timeSeriesTable({
  entityNames: companies,
  yearCount: 6,
  lastYear: 2024,
  measure: 'income',
}).rows.map((row) => ({
  company: String(row.State),
  year: String(row.Year),
  revenue:
    row.Year === '2024'
      ? finalValues[companies.indexOf(String(row.State))]
      : Number(row['Median household income']) / 1000,
}));

export const LINE_TITLE = 'Six companies kept growing, and each of them did it in its own way';
export const BAR_TITLE = 'The same companies in 2024';
export const TABLE_TITLE = 'The same companies as a table';

/** Six series over six years. */
export const lineSpec = {
  mark: 'line',
  data: rows,
  encoding: {
    x: { field: 'year', type: 'temporal', axis: { format: '%Y' } },
    y: { field: 'revenue', type: 'quantitative', axis: { title: 'Revenue, $ billions' } },
    color: { field: 'company', type: 'nominal' },
  },
  chrome: { title: LINE_TITLE, subtitle: 'Annual revenue, $ billions', source: 'Made up' },
} satisfies VizSpec;

/** Each company's 2024 revenue. */
export const barSpec = {
  mark: 'bar',
  data: rows.filter((row) => row.year === '2024'),
  encoding: {
    x: { field: 'revenue', type: 'quantitative' },
    y: { field: 'company', type: 'nominal', sort: '-x' },
  },
  chrome: { title: BAR_TITLE, source: 'Made up' },
} satisfies VizSpec;

/** The 2024 rows as a table. */
export const tableSpec = {
  type: 'table',
  data: rows.filter((row) => row.year === '2024'),
  columns: [
    { key: 'company', label: 'Company' },
    { key: 'revenue', label: 'Revenue', format: '$,.0f', sortable: true },
  ],
  chrome: { title: TABLE_TITLE },
} satisfies VizSpec;

export const COLUMN_TITLE = 'Revenue in 2024, a column for each company';

/** The 2024 revenues as columns, each company in its own palette color, which the bars fill with directly. */
export const columnSpec = {
  mark: 'bar',
  data: rows.filter((row) => row.year === '2024'),
  encoding: {
    x: { field: 'company', type: 'nominal' },
    y: { field: 'revenue', type: 'quantitative' },
    color: { field: 'company', type: 'nominal' },
  },
  chrome: { title: COLUMN_TITLE, source: 'Made up' },
} satisfies VizSpec;

/** The bar chart with a `height` of its own, as a post sets for a chart with many rows. */
export const TALL_HEIGHT = 1000;
export const tallBarSpec = { ...barSpec, height: TALL_HEIGHT } satisfies VizSpec;

export const EMBED_FOOTER =
  'Revenue is as reported, in nominal dollars, for each company’s own fiscal year, and is not adjusted for inflation.';
export const EMBED_TITLE = 'Six companies kept growing, and each of them did it in its own way';

/** The 2024 bars with a long title, subtitle, source and footer that wrap onto more lines as the chart narrows, and chrome that grows the chart. */
export const embedSpec = {
  ...barSpec,
  chromeLayout: 'grow',
  watermark: false,
  chrome: {
    title: EMBED_TITLE,
    subtitle: 'Annual revenue in 2024, $ billions, for the six companies in the sample',
    source: 'Made up',
    footer: EMBED_FOOTER,
  },
} satisfies VizSpec;

export const RANGE_COLORS = ['#d62728', '#ff7f0e', '#1f77b4', '#2ca02c', '#9467bd', '#8c564b'];

/** The column chart with its series colors named in the spec, as a post that picks its own colors does. */
export const rangeColumnSpec = {
  ...columnSpec,
  encoding: {
    ...columnSpec.encoding,
    color: {
      field: 'company',
      type: 'nominal',
      scale: { domain: companies, range: RANGE_COLORS },
    },
  },
} satisfies VizSpec;
