import { clarity, type VizSpec } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { internetUse2024 } from './data';

const internetUse: VizSpec = {
  theme: clarity,
  watermark: false,
  chromeLayout: 'grow',
  mark: 'bar',
  data: internetUse2024.rows.map((row) => ({ ...row })),
  encoding: {
    y: { field: 'country', type: 'nominal', sort: null },
    x: {
      field: 'share',
      type: 'quantitative',
      scale: { domain: [0, 100] },
      axis: { title: 'Share of population · %' },
    },
  },
  labels: { density: 'all', format: '.0f', suffix: '%' },
  chrome: {
    title: 'Internet use ranges from 41% in Nigeria to 98% in South Korea',
    subtitle: 'Share of each country’s population using the internet, 2024',
    source: { text: internetUse2024.source, href: internetUse2024.sourceURL },
    footer:
      'Internet users are people who used the internet from any location, on any device, in the last three months.',
  },
};

export const figures = {
  reflow: {
    kind: 'width',
    spec: internetUse,
    caption:
      'Drag the frame from Desktop to Phone. The title, subtitle and note wrap onto more lines, so the chart gets taller as the frame gets narrower.',
  },
  fixedVsResized: {
    kind: 'embed-compare',
    spec: internetUse,
    caption:
      'Both frames hold the same chart, and the top frame’s height was measured once, at 720 px wide, the middle of the range. Drag the right edge narrower and the text wraps onto more lines: the bottom frame grows to fit, while the top frame keeps its height and cuts off the bottom of the chart, the footnote first. Drag it wider and the top frame keeps its height again, so it shows empty space under the chart.',
  },
} satisfies Record<string, BlogFigure>;
