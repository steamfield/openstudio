import type { VizSpec } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { turnout } from './data';

/*
 * The toggle's two views are the specs OpenStudio's editor writes for one wide table (State,
 * 2020, 2024, sorted by the change): Chart type Grouped bar with both year columns as Values
 * (the editor stacks them into Series and Value rows) and data labels off, and Chart type
 * Range plot. Generated with the real operations on 2026-12-07; the row ids are the state names.
 * Two additions: `height`, and the grouped bars' colors (below). The editor sizes a chart to its preview pane, and 51 states need about
 * 1,000 pixels, more than the blog column gives a chart by default.
 */

/** Tall enough to label all 51 rows, at desktop and phone widths. */
const TALL = 1000;

/** The theme the editor writes into a new chart's spec. */
const editorTheme = {
  colors: {
    background: { light: '#ffffff', dark: '#09090b' },
    axis: { light: '#52525b', dark: '#a1a1aa' },
  },
  chrome: { eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } } },
};

const TITLE = 'Turnout fell in most states from 2020 to 2024';
const MEASURE = 'Share of eligible voters who cast a ballot, %.';
const source = { text: turnout.source, href: turnout.sourceURL };
const shared = {
  theme: editorTheme,
  watermark: true,
  responsive: { preserveEnd: true, labelSummary: true },
} as const;

const groupedBars = {
  ...shared,
  data: turnout.rows.flatMap((row) =>
    (['2020', '2024'] as const).map((year) => ({
      _rowId: row.state,
      State: row.state,
      Series: year,
      Value: year === '2020' ? row.y2020 : row.y2024,
      _studioStack: JSON.stringify([row.state, year]),
    })),
  ),
  fields: {
    State: { type: 'text' },
    _rowId: { type: 'text', role: 'identity' },
    Series: { type: 'text' },
    Value: { type: 'number' },
    _studioStack: { type: 'text', role: 'identity' },
  },
  chrome: { title: TITLE, subtitle: `${MEASURE} States sorted by the change.`, source },
  mark: 'bar',
  encoding: {
    key: { field: '_studioStack', type: 'nominal' },
    x: { field: 'Value', type: 'quantitative', stack: null },
    y: { field: 'State', type: 'nominal' },
    // The range plot's own gray and teal, so 2020 and 2024 keep their colors when the view switches.
    color: {
      field: 'Series',
      type: 'nominal',
      scale: { domain: ['2020', '2024'], range: ['#9d9d9d', '#0a879e'] },
    },
  },
  labels: false,
  height: TALL,
} as VizSpec;

/** The wide rows the range plot reads, one per state. */
function wideRows(rows: readonly (typeof turnout.rows)[number][]) {
  return rows.map((row) => ({
    _rowId: row.state,
    State: row.state,
    2020: row.y2020,
    2024: row.y2024,
  }));
}

const rangeFields = {
  2020: { type: 'number' },
  2024: { type: 'number' },
  State: { type: 'text' },
  _rowId: { type: 'text', role: 'identity' },
} as const;

const rangeEncoding = {
  key: { field: '_rowId', type: 'nominal' },
  x: { field: '2020', type: 'quantitative' },
  y: { field: 'State', type: 'nominal' },
  x2: { field: '2024', type: 'quantitative' },
} as const;

const dumbbell = {
  ...shared,
  data: wideRows(turnout.rows),
  fields: rangeFields,
  chrome: {
    title: TITLE,
    subtitle: `${MEASURE} Gray dots are 2020, teal dots 2024. States sorted by the change.`,
    source,
  },
  mark: 'range',
  encoding: rangeEncoding,
  height: TALL,
} as VizSpec;

/*
 * Not something the editor can make: its Range plot has one color. This is the editor's range
 * spec with a color encoding on a Direction column added by hand, for the 14 states where
 * turnout moved by less than one point.
 */
const small = turnout.rows.filter((row) => Math.abs(row.y2024 - row.y2020) < 1);
const byDirection = {
  ...shared,
  data: wideRows(small).map((row) => ({
    ...row,
    Direction: row[2024] > row[2020] ? 'Rose' : 'Fell',
  })),
  fields: { ...rangeFields, Direction: { type: 'text' } },
  chrome: {
    title: 'Where turnout moved by less than a point',
    subtitle: `${MEASURE} Gray dots are 2020; the 2024 dot and its line are colored by direction.`,
    source,
  },
  mark: 'range',
  encoding: {
    ...rangeEncoding,
    color: {
      field: 'Direction',
      type: 'nominal',
      scale: { domain: ['Fell', 'Rose'], range: ['#b45309', '#0f766e'] },
    },
  },
} as VizSpec;

export const figures = {
  groupedVsDumbbell: {
    kind: 'toggle',
    groupLabel: 'Chart type',
    views: [
      { label: 'Grouped bars', spec: groupedBars },
      { label: 'Dumbbell', spec: dumbbell },
    ],
    caption:
      'Both views draw the same 102 numbers. In grouped bars the change is the difference between two long bars; in the dumbbell it is the line between two dots, and the rows are sorted by it, from California’s fall at the top to Nevada’s rise at the bottom.',
  },
  colorByDirection: {
    kind: 'still',
    spec: byDirection,
    width: 640,
    // Room for 14 rows without the labels touching.
    height: 440,
    caption:
      'With gaps this small, the line alone doesn’t show which way a state moved. Coloring the 2024 end by direction does. OpenStudio’s Range plot can’t do this yet; this chart was drawn from a hand-edited spec.',
    alt: 'Dumbbell chart of 14 states whose turnout changed by less than one point between 2020 and 2024. Rhode Island, North Dakota and Georgia rose and are colored teal; Oklahoma, Missouri, New Mexico, Idaho, Vermont, Nebraska, North Carolina, Virginia, Maine, New Hampshire and Maryland fell and are colored amber.',
  },
} satisfies Record<string, BlogFigure>;
