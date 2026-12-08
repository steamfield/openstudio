import { clarity, type VizSpec } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { unemploymentRate } from './data';

const unemployment: VizSpec = {
  theme: clarity,
  watermark: false,
  chromeLayout: 'grow',
  responsive: { preserveEnd: true },
  mark: { type: 'line', interpolate: 'linear' },
  data: unemploymentRate.rows.map((row) => ({ ...row })),
  encoding: {
    x: { field: 'month', type: 'temporal', axis: { format: '%b %Y' } },
    y: {
      field: 'rate',
      type: 'quantitative',
      format: '.1f',
      scale: { domain: [3.5, 4.75] },
      axis: { title: 'Unemployment rate · %', format: '.1f' },
    },
  },
  annotations: [
    {
      type: 'text',
      x: '2025-11',
      y: 4.5,
      text: 'Peak: 4.5% in November 2025',
      anchor: 'top',
    },
  ],
  chrome: {
    title: 'Unemployment is back down to 4.0%',
    subtitle: 'U.S. unemployment rate, seasonally adjusted, January 2024 to November 2026',
    source: { text: unemploymentRate.source, href: unemploymentRate.sourceURL },
    footer:
      'BLS published no October 2025 rate because of the 2025 federal government shutdown.',
  },
};

export const figures = {
  unemploymentWidth: {
    kind: 'width',
    spec: unemployment,
    caption:
      'This is the embed a desk would upload, drawn live. Drag the edge from Desktop to Phone and the chart lays itself out again at each width; at Phone the title wraps and the January 2025 date label drops so the dates don’t collide.',
  },
} satisfies Record<string, BlogFigure>;
