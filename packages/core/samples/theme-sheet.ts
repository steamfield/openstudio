/** Theme-neutral examples: every color comes from the draft supplied by the sheet. */
import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import worldTopo from 'world-atlas/countries-110m.json';
import { bigTechRevenue, populationByCountry, stockPerformance, worldGdp } from './data';

const line: ChartSpec = {
  mark: 'line',
  data: [...bigTechRevenue.data],
  encoding: {
    x: { field: 'year', type: 'temporal', axis: { format: '%Y' } },
    y: { field: 'revenue', type: 'quantitative' },
    color: { field: 'company', type: 'nominal' },
  },
  chrome: {
    title: 'Amazon pulls away from its peers',
    subtitle: 'Annual revenue, 2019–2024 · $ billions',
    source: bigTechRevenue.source,
  },
};
const bar: ChartSpec = {
  mark: 'bar',
  data: [...populationByCountry.data].slice(0, 6),
  encoding: {
    x: { field: 'population', type: 'quantitative' },
    y: { field: 'country', type: 'nominal', sort: null },
  },
  chrome: { title: 'The most populous countries', source: populationByCountry.source },
};
const map: GeoMapSpec = {
  type: 'map',
  data: [...worldGdp.data],
  geo: { features: worldTopo, projection: 'equalEarth' },
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'gdp', type: 'quantitative', format: '$,.0f' },
  },
  chrome: { title: 'Economic output, per person', source: worldGdp.source },
};
const table: TableSpec = {
  type: 'table',
  mobileLayout: 'scroll',
  data: [...stockPerformance.data].slice(0, 5),
  columns: [
    { key: 'ticker', label: 'Ticker' },
    { key: 'name', label: 'Company' },
    { key: 'price', label: 'Price', format: '$,.2f' },
    { key: 'ytdChange', label: 'YTD change', format: '+.1f' },
  ],
  chrome: { title: 'Company performance', source: stockPerformance.source },
};
export const themeSheetSpecs = [line, bar, map, table];
