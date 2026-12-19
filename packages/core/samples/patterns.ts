import type { ChartSpec, VizSpec } from '@opendata-ai/openchart-core';
import worldTopo from 'world-atlas/countries-110m.json';
import { CLARITY_SNAPSHOT } from '../src/theme/built-in';
import {
  bigTechRevenue,
  electricityMix,
  energyMix,
  globalTemperature,
  healthSpending,
  incomeDistribution,
  lifeExpectancyChange,
  populationByCountry,
  stockPerformance,
  worldGdp,
} from './data';

export interface ReferencePattern {
  id: string;
  title: string;
  description: string;
  takeaway: string;
  spec: VizSpec;
}
const common = { theme: CLARITY_SNAPSHOT, watermark: false, animation: 'fluid' as const };
const keyedRevenue = bigTechRevenue.data.map((row) => ({
  ...row,
  id: `${row.company.toLowerCase()}_${row.year.replaceAll('-', '')}`,
}));
export const revenueSpec: ChartSpec = {
  ...common,
  chromeLayout: 'grow',
  responsive: { preserveEnd: true, labelSummary: true },
  mark: 'line',
  data: keyedRevenue,
  encoding: {
    key: { field: 'id', type: 'nominal' },
    x: { field: 'year', type: 'temporal', axis: { format: '%Y' } },
    y: {
      field: 'revenue',
      type: 'quantitative',
      format: '$,.0f',
      axis: { title: 'Revenue · $ billions', format: ',.0f' },
    },
    color: {
      field: 'company',
      type: 'nominal',
      scale: {
        domain: ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'],
      },
    },
  },
  seriesStyles: {
    Amazon: { strokeWidth: 3 },
    Apple: { lineStyle: 'dashed' },
    Alphabet: { lineStyle: 'dotted' },
  },
  endpointLabels: { format: '$,.0f' },
  fields: {
    id: { type: 'text', role: 'identity' },
    revenue: {
      measure: 'annual-revenue',
      unit: 'USD billions',
      provenance: 'Rounded historical example; not a financial data feed.',
    },
  },
  chrome: {
    title: 'Amazon pulls away from its peers',
    subtitle: 'Annual revenue, 2019–2024 · $ billions',
    source: bigTechRevenue.source,
    footer: 'Rounded example data; fiscal-year reporting periods differ.',
  },
};

export const referencePatterns: ReferencePattern[] = [
  {
    id: 'line',
    title: 'Change over time',
    description: 'Find the signal in several series',
    takeaway: 'Read Amazon’s 2024 value and identify the nearest peer.',
    spec: revenueSpec,
  },
  {
    id: 'ranking',
    title: 'A clear comparison',
    description: 'Make magnitude easy to read',
    takeaway: 'Identify the two largest populations in the supplied order.',
    spec: {
      ...common,
      mark: { type: 'bar', fill: '#0f766e' },
      data: [...populationByCountry.data],
      encoding: {
        key: { field: 'country', type: 'nominal', sort: null },
        x: {
          field: 'population',
          type: 'quantitative',
          format: '.3~s',
          axis: { title: 'Population', format: '.2~s' },
        },
        y: { field: 'country', type: 'nominal', sort: null },
      },
      labels: { density: 'all', format: '.3~s' },
      chrome: {
        title: 'Two countries, more than a billion people each',
        subtitle: 'Population estimates · 2025',
        source: populationByCountry.source,
      },
    },
  },
  {
    id: 'composition',
    title: 'Parts of the whole',
    description: 'Show how the mix is changing',
    takeaway: 'Identify the dominant sources and how their shares changed.',
    spec: {
      ...common,
      mark: 'area',
      responsive: { preserveEnd: true },
      data: [...energyMix.data],
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: {
          field: 'energy',
          type: 'quantitative',
          stack: 'zero',
          axis: { title: 'Share of primary energy · %' },
        },
        color: { field: 'source', type: 'nominal' },
      },
      fields: { energy: { measure: 'primary-energy-share', unit: '%', representation: 'percent' } },
      chrome: {
        title: 'Fossil fuels still dominate the mix',
        subtitle: 'Global primary energy by source · 2015–2022',
        source: energyMix.source,
      },
    },
  },
  {
    id: 'distribution',
    title: 'Spread & outliers',
    description: 'Look beyond the average',
    takeaway: 'Compare the spread; recognize this is illustrative sampled data.',
    spec: {
      ...common,
      mark: 'beeswarm',
      data: incomeDistribution.data.map((row, i) => ({ ...row, id: `income:${i}` })),
      encoding: {
        key: { field: 'id', type: 'nominal' },
        x: {
          field: 'income',
          type: 'quantitative',
          axis: { title: 'Household income · $ thousands' },
        },
        y: { field: 'region', type: 'nominal' },
      },
      chrome: {
        title: 'Income varies within every region',
        subtitle: 'Illustrative household draws, not population microdata',
        source: incomeDistribution.source,
      },
    },
  },
  {
    id: 'change',
    title: 'Before & after',
    description: 'Connect two moments directly',
    takeaway: 'Read Japan’s endpoints and their absolute difference.',
    spec: {
      ...common,
      mark: 'range',
      data: [...lifeExpectancyChange.data],
      encoding: {
        key: { field: 'country', type: 'nominal', sort: null },
        y: { field: 'country', type: 'nominal', sort: null },
        x: {
          field: 'y2000',
          type: 'quantitative',
          title: '2000',
          axis: { title: 'Life expectancy · years' },
        },
        x2: { field: 'y2023', type: 'quantitative', title: '2023' },
      },
      fields: {
        y2000: { measure: 'life-expectancy', unit: 'years' },
        y2023: { measure: 'life-expectancy', unit: 'years' },
      },
      chrome: {
        title: 'Longer lives, persistent gaps',
        subtitle: 'Life expectancy at birth · gray: 2000 · teal: 2023',
        source: lifeExpectancyChange.source,
      },
    },
  },
  {
    id: 'map',
    title: 'A geographic lens',
    description: 'Locate the differences',
    takeaway: 'Inspect a country and distinguish missing observations.',
    spec: {
      ...common,
      type: 'map',
      geo: { features: worldTopo, projection: 'equalEarth' },
      data: [...worldGdp.data],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: {
          field: 'gdp',
          type: 'quantitative',
          title: 'GDP per capita · US$',
          format: '$,.0f',
        },
      },
      fields: {
        gdp: { label: 'GDP per capita', unit: 'USD', measure: 'gdp-per-capita' },
        id: { label: 'Country code' },
      },
      chrome: {
        title: 'Economic output, per person',
        subtitle: 'GDP per capita · current US dollars · 2023',
        source: worldGdp.source,
      },
    },
  },
  {
    id: 'table',
    title: 'The details matter',
    description: 'Compare precise values',
    takeaway: 'Find a company and compare its price and year-to-date change.',
    spec: {
      ...common,
      type: 'table',
      mobileLayout: 'priority',
      data: [...stockPerformance.data],
      columns: [
        { key: 'ticker', label: 'Ticker', sortable: true, priority: 1 },
        { key: 'name', label: 'Company', priority: 2 },
        { key: 'price', label: 'Price', format: '$,.2f', sortable: true, priority: 1 },
        {
          key: 'ytdChange',
          label: 'YTD change (%)',
          format: '+.1f',
          delta: true,
          sortable: true,
          priority: 1,
        },
        { key: 'sector', label: 'Sector', priority: 2 },
        { key: 'trend', label: 'Recent trend', sparkline: { type: 'line' }, priority: 2 },
      ],
      fields: {
        ytdChange: {
          label: 'YTD change',
          unit: '%',
          measure: 'ytd-price-change',
          representation: 'percent',
        },
        price: { label: 'Price', unit: 'USD' },
      },
      search: true,
      pagination: { pageSize: 10 },
      chrome: {
        title: 'A closer look at company performance',
        subtitle: 'Illustrative prices and year-to-date changes · not live market data',
        source: stockPerformance.source,
      },
    },
  },
  {
    id: 'narrative',
    title: 'Build a narrative',
    description: 'One dataset, a sequence of ideas',
    takeaway: 'Follow the same companies across years without losing orientation.',
    spec: {
      ...revenueSpec,
      chrome: { ...revenueSpec.chrome, title: 'Start together. Follow the divergence.' },
    },
  },
  {
    id: 'relationship',
    title: 'Two measures at once',
    description: 'See how one value tracks another',
    takeaway: 'Find the United States, then the countries that live longer on far less.',
    spec: {
      ...common,
      mark: { type: 'point', trendline: false },
      data: healthSpending.data.map((row) => ({
        ...row,
        group: row.country === 'United States' ? 'United States' : 'Other OECD members',
      })),
      encoding: {
        key: { field: 'country', type: 'nominal' },
        x: {
          field: 'spending',
          type: 'quantitative',
          format: '$,.0f',
          scale: { domain: [0, 15000] },
          axis: { title: 'Health spending per person · US$', format: '$,.0f' },
        },
        y: {
          field: 'lifeExpectancy',
          type: 'quantitative',
          format: '.1f',
          scale: { domain: [74, 85] },
          axis: { title: 'Life expectancy at birth · years', format: '.0f' },
        },
        size: {
          field: 'population',
          type: 'quantitative',
          format: '.3~s',
          title: 'Population',
          scale: { domain: [0, 340000000], range: [2, 22] },
        },
        color: {
          field: 'group',
          type: 'nominal',
          scale: {
            domain: ['United States', 'Other OECD members'],
            range: ['#be0600', '#8a939e'],
          },
        },
        tooltip: [
          { field: 'country', type: 'nominal', title: 'Country' },
          {
            field: 'spending',
            type: 'quantitative',
            title: 'Health spending per person',
            format: '$,.0f',
          },
          {
            field: 'lifeExpectancy',
            type: 'quantitative',
            title: 'Life expectancy',
            format: '.1f',
          },
          { field: 'population', type: 'quantitative', title: 'Population', format: '.3~s' },
        ],
      },
      fields: {
        spending: { label: 'Health spending per person', unit: 'USD' },
        lifeExpectancy: { label: 'Life expectancy', unit: 'years' },
        population: { label: 'Population' },
      },
      annotations: [
        {
          type: 'text',
          x: 13528,
          y: 78.4,
          text: '**United States**',
          subtitle: '$13,528 per person\n78.4 years',
          anchor: 'left',
          offset: { dx: -30, dy: 30 },
          connector: false,
          dot: false,
          priority: 1,
        },
        {
          type: 'text',
          x: 11764,
          y: 84.1,
          text: '**Switzerland**',
          subtitle: '$11,764 per person, 84.1 years',
          anchor: 'left',
          offset: { dx: -10, dy: 0 },
          connector: false,
          priority: 3,
        },
        {
          type: 'text',
          x: 1163,
          y: 80.8,
          text: '**Costa Rica**',
          subtitle: '$1,163 per person, 80.8 years',
          anchor: 'right',
          offset: { dx: 150, dy: 50 },
          priority: 2,
        },
      ],
      chrome: {
        title:
          'The US spends the most on health, yet Americans die younger than people in most OECD countries',
        subtitle:
          'Health spending per person and life expectancy · 38 OECD members, 2023 · circle size is population',
        source: healthSpending.source,
        footer:
          'Spending per person is health spending’s share of GDP times GDP per person, in current US dollars. Life expectancy is the World Bank series.',
      },
    },
  },
  {
    id: 'small-multiples',
    title: 'Side by side',
    description: 'Repeat one chart for each group',
    takeaway: 'Find each country’s largest source, then the countries that share one.',
    spec: {
      ...common,
      mark: 'bar',
      data: [...electricityMix.data],
      encoding: {
        x: {
          field: 'share',
          type: 'quantitative',
          format: '.1f',
          scale: { domain: [0, 80] },
          axis: false,
        },
        y: { field: 'source', type: 'nominal', sort: null },
        color: { field: 'source', type: 'nominal', sort: null },
        column: { field: 'country', type: 'nominal', sort: null },
      },
      legend: { show: false },
      labels: { format: '.0f' },
      // Ten panels stack in one column on a phone, so the chrome takes one line each there.
      overrides: {
        compact: {
          chrome: {
            subtitle: '% of electricity generated, 2024',
            footer: 'Oil and bioenergy are not shown.',
          },
        },
      },
      fields: {
        share: { label: 'Share of generation', unit: '%', representation: 'percent' },
      },
      chrome: {
        title: 'Coal powers China and India. France runs on nuclear, Brazil and Canada on hydro',
        subtitle: 'Share of electricity generated · % · ten largest generators, 2024',
        source: electricityMix.source,
        footer: 'Oil and bioenergy are not shown, so shares sum to less than 100.',
      },
    },
  },
  {
    id: 'record',
    title: 'A long record',
    description: 'Measure every year against a baseline',
    takeaway: 'Find the first year above 1.5 °C and how recent the warmest years are.',
    spec: {
      ...common,
      mark: { type: 'bar', fill: '#d9480f' },
      data: [...globalTemperature.data],
      encoding: {
        x: { field: 'year', type: 'temporal', axis: { format: '%Y' } },
        y: {
          field: 'anomaly',
          type: 'quantitative',
          format: '+.2f',
          scale: { domain: [-0.5, 1.75] },
          axis: { title: 'Difference from the 1850–1900 average · °C', format: '+.1f' },
        },
      },
      labels: { density: 'none' },
      fields: {
        anomaly: { label: 'Temperature difference', unit: '°C' },
      },
      annotations: [
        {
          type: 'refline',
          y: 1.5,
          label: '1.5 °C',
          style: 'dashed',
          labelPlacement: 'start',
        },
        {
          type: 'text',
          x: '2024-01-01',
          y: 1.54,
          text: '**2024: +1.54 °C**',
          subtitle: 'the first year past 1.5 °C',
          anchor: 'left',
          offset: { dx: -40, dy: 40 },
        },
      ],
      chrome: {
        title: '2024 was the first year more than 1.5 °C warmer than pre-industrial times',
        subtitle:
          'Global mean surface temperature by year, 1850–2024 · °C above the 1850–1900 average',
        source: globalTemperature.source,
        footer: 'The Paris Agreement’s 1.5 °C goal refers to a 20-year average, not a single year.',
      },
    },
  },
];
