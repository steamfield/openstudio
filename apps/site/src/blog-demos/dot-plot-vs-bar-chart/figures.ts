import type { VizSpec } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { midwestLifeExpectancy as source } from './data';

/*
 * Each view is the spec OpenStudio's editor writes for this table: a CSV of State and
 * Life expectancy, Chart type Bar, the title, description and linked source set, bars sorted
 * by value (largest first) and the label format .1f, then Chart type Lollipop and Dot plot.
 * Changing the type drops the label format, as the editor does. Generated with the real
 * operations (chartType.choose and the rest) on 2026-12-07; the row ids are the state names.
 */

/** The theme the editor writes into a new chart's spec. */
const editorTheme = {
  colors: {
    background: { light: '#ffffff', dark: '#09090b' },
    axis: { light: '#52525b', dark: '#a1a1aa' },
  },
  chrome: { eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } } },
};

const STATE = 'State';
const YEARS = 'Life expectancy';

/** What every view shares: the rows, fields, chrome and theme. */
function base() {
  return {
    data: source.rows.map((row) => ({ _rowId: row.state, [STATE]: row.state, [YEARS]: row.years })),
    fields: {
      [STATE]: { type: 'text' },
      [YEARS]: { type: 'number' },
      _rowId: { type: 'text', role: 'identity' },
    },
    chrome: {
      title: 'Life expectancy at birth in the Midwest, 2022',
      subtitle: 'Years',
      source: { text: source.source, href: source.sourceURL },
    },
    theme: editorTheme,
    watermark: true,
    responsive: { preserveEnd: true, labelSummary: true },
  } as const;
}

/** Labels on y, values on x, states sorted by value, largest first. */
function encoding() {
  return {
    key: { field: '_rowId', type: 'nominal' },
    x: { field: YEARS, type: 'quantitative' },
    y: { field: STATE, type: 'nominal', sort: '-x' },
  } as const;
}

const bars = { ...base(), mark: 'bar', encoding: encoding(), labels: { format: '.1f' } } as VizSpec;

const lollipops = { ...base(), mark: 'lollipop', encoding: encoding() } as VizSpec;

/*
 * The editor's Dot plot is mark 'point' with the same encoding. Two additions on top of it:
 * OpenChart 9.13.0 draws its scatter trend line through any point chart, including one with
 * states on the y axis, and labels only every third state. `trendline: false` and an explicit
 * label for every state undo both; remove them once OpenChart stops doing either on a category
 * axis.
 */
const dots = {
  ...base(),
  mark: { type: 'point', trendline: false },
  encoding: {
    ...encoding(),
    // A round 75 to 80 instead of the fitted 75.2 to 79.3, so Missouri's and Minnesota's dots
    // don't sit on the plot's edges.
    x: { ...encoding().x, scale: { domain: [75, 80] } },
    y: { ...encoding().y, axis: { values: source.rows.map((row) => row.state) } },
  },
} as VizSpec;

export const figures = {
  barsLollipopsDots: {
    kind: 'toggle',
    groupLabel: 'Chart type',
    views: [
      { label: 'Bars', spec: bars },
      { label: 'Lollipops', spec: lollipops },
      { label: 'Dots', spec: dots },
    ],
    caption:
      'Every bar and lollipop starts at zero, so the four years between Minnesota and Missouri are a sliver at the tips. Switch to Dots and the axis runs from 75 to 80, so the same four years fill most of the width.',
  },
} satisfies Record<string, BlogFigure>;
