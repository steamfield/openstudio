/**
 * Figures for "How to annotate a chart". One chart of US inflation drawn twice
 * as stills: bare, with a title that names the topic, and annotated, with a
 * title that states the finding, a reference line at the Fed's target, a shaded
 * range for its rate increases and one note on the peak.
 */
import { type Annotation, type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { pceInflation } from './data';

const NOTES: Annotation[] = [
  {
    type: 'refline',
    y: 2,
    label: 'Fed’s 2% target',
    style: 'dashed',
    labelPlacement: 'end',
    labelAnchor: 'bottom',
  },
  {
    type: 'range',
    x1: '2022-03-17',
    x2: '2023-07-27',
    label: 'Fed raises rates 11 times',
    labelAnchor: 'top',
    labelOffset: { dx: 0, dy: 134 },
    opacity: 0.12,
  },
  {
    type: 'text',
    x: '2022-04-01',
    y: 6.9,
    text: '6.9% in spring 2022',
    anchor: 'left',
    offset: { dx: -28, dy: 0 },
  },
];

function inflationSpec(annotated: boolean): ChartSpec {
  return {
    theme: clarity,
    watermark: false,
    mark: 'line',
    data: pceInflation.data,
    encoding: {
      x: { field: 'quarter', type: 'temporal', axis: { format: '%Y' } },
      y: {
        field: 'inflation',
        type: 'quantitative',
        format: '.1f',
        axis: { title: 'Change from a year earlier · %', format: '.0f' },
      },
    },
    ...(annotated ? { annotations: NOTES } : {}),
    chrome: {
      title: annotated
        ? 'Inflation has stayed above the Fed’s target since 2021'
        : 'PCE price index, 2015–2026',
      subtitle: 'Change in the PCE price index from a year earlier, by quarter · %',
      source: { text: pceInflation.source, href: pceInflation.url },
    },
  };
}

export const figures = {
  bare: {
    kind: 'still',
    spec: inflationSpec(false),
    width: 640,
    height: 400,
    caption:
      'The chart with a topic for a title and nothing else. Every number is right, and the reader has to work out what matters.',
    alt: 'Line chart of US inflation by quarter from 2015 to 2026. It hovers near 2% until 2021, climbs to about 7% in 2022, falls back toward 2.5% and rises again in 2026. The title only names the measure.',
  },
  annotated: {
    kind: 'still',
    spec: inflationSpec(true),
    width: 640,
    height: 400,
    caption:
      'The same chart with a title that states the finding, a dashed line at the target, a shaded band for the rate increases and one note on the peak.',
    alt: 'The same inflation line titled "Inflation has stayed above the Fed’s target since 2021". A dashed line at 2% is labeled as the Fed’s target, a shaded band from March 2022 to July 2023 is labeled "Fed raises rates 11 times", and a note marks the 6.9% peak in spring 2022.',
  },
} satisfies Record<string, BlogFigure>;
