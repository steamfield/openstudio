/**
 * Figures for "Colorblind-safe chart colors: what to check". One chart of US
 * electricity by source, drawn twice: in the first four colors of D3's
 * category10 palette with a legend, then in four dark colors from Paul Tol's
 * muted scheme with the series named at the ends of the lines.
 */
import { type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { electricitySource } from './data';

const FUELS = ['Coal', 'Gas', 'Nuclear', 'Wind and solar'];

function electricitySpec(range: string[], labels: 'legend' | 'ends'): ChartSpec {
  return {
    theme: clarity,
    watermark: false,
    mark: 'line',
    data: electricitySource.data,
    encoding: {
      x: { field: 'year', type: 'temporal', axis: { format: '%Y' } },
      y: {
        field: 'share',
        type: 'quantitative',
        format: '.1f',
        axis: { title: 'Share of generation · %', format: '.0f' },
      },
      color: { field: 'fuel', type: 'nominal', scale: { domain: FUELS, range } },
    },
    ...(labels === 'legend'
      ? { legend: { position: 'top' as const }, endpointLabels: false }
      : { legend: { show: false }, endpointLabels: { format: '.1f' } }),
    chrome: {
      title: 'Wind and solar passed coal in 2024',
      subtitle: 'Share of US electricity generation by source, 2005–2025 · %',
      source: { text: electricitySource.source, href: electricitySource.url },
    },
  };
}

/** D3's category10 order is blue, orange, green, red; here mapped to coal, gas, nuclear, wind and solar. */
const CATEGORY10 = ['#d62728', '#ff7f0e', '#1f77b4', '#2ca02c'];
/**
 * Wine, indigo, purple and green from Paul Tol's muted scheme
 * (https://sronpersonalpages.nl/~pault/): the four that reach 4.5:1 on white,
 * so the series names drawn in them pass as text.
 */
const TOL_DARK = ['#882255', '#332288', '#AA4499', '#117733'];

export const figures = {
  redGreen: {
    kind: 'vision',
    spec: electricitySpec(CATEGORY10, 'legend'),
    caption:
      'Coal is red and wind and solar are green, identified only by the legend. Switch to Deuteranopia or Protanopia and try to say which line rose after 2020.',
  },
  tolLabeled: {
    kind: 'vision',
    spec: electricitySpec(TOL_DARK, 'ends'),
    caption:
      'The same data in four dark colors from Paul Tol’s muted palette, with each line named at its end. Try every setting: the lines stay apart, and the names would carry the chart even if they didn’t.',
  },
} satisfies Record<string, BlogFigure>;
