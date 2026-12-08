import type { VizSpec } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { globalTemperature } from './data';

/** The spec the post's MCP session saved at revision 4, without its generated row ids. */
const sessionChart: VizSpec = {
  fields: {
    Year: { type: 'date' },
    'Departure from Average': { type: 'number' },
  },
  chrome: {
    title: 'The 10 warmest years on record all came after 2014',
    subtitle: 'Global land and ocean temperature, 1976–2025',
    source: { text: globalTemperature.source, href: globalTemperature.sourceURL },
  },
  theme: {
    colors: {
      background: { light: '#ffffff', dark: '#09090b' },
      axis: { light: '#52525b', dark: '#a1a1aa' },
    },
    chrome: { eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } } },
  },
  watermark: true,
  responsive: { preserveEnd: true, labelSummary: true },
  mark: 'line',
  data: globalTemperature.rows.map((row) => ({ ...row })),
  encoding: {
    x: { field: 'Year', type: 'temporal' },
    y: {
      field: 'Departure from Average',
      type: 'quantitative',
      axis: { title: '°C above the 1901–2000 average' },
    },
  },
  annotations: [
    { id: 'warmest', type: 'text', x: '2024', y: 1.26, text: '2024, the warmest year: 1.26°C' },
  ],
};

export const figures = {
  sessionChart: {
    kind: 'still',
    spec: sessionChart,
    width: 768,
    height: 480,
    caption:
      'The chart at the end of the session: the agent’s title, source and note, and the axis title I typed in the editor.',
    alt: 'Line chart of global land and ocean temperature from 1976 to 2025, in degrees Celsius above the 1901–2000 average. The line climbs from about 0 in 1976 to a peak of 1.26 in 2024, labeled as the warmest year, then 1.12 in 2025.',
  },
} satisfies Record<string, BlogFigure>;
