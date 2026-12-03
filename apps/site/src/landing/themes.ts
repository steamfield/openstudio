/**
 * The themes section's data: one stacked bar chart of the stored OpenData
 * electricity rows, and the three themes it is drawn in. Broadsheet is built
 * into the editor; Quarterly and Loud are theme files in ./themes/, the same
 * `.theme.json` files the editor's theme library imports and exports.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { StudioTheme } from '../lib/studio-export';
import { countryElectricityShare, OPENDATA_DATASET_URL, OPENDATA_SOURCE } from './opendata';
import loud from './themes/loud.theme.json';
import quarterly from './themes/quarterly.theme.json';

/** A theme the section draws the chart in: built into the editor, or a theme file and its path in the site. */
export type ThemeDemo =
  | { kind: 'built-in'; id: string; name: string; note: string }
  | { kind: 'file'; file: StudioTheme; path: string; name: string; note: string };

/**
 * A theme file as core's `StudioTheme`. JSON imports type their strings loosely,
 * so this asserts the shape; themes.test.ts parses each file with core's
 * `parseTheme`, the editor's own import check, so a file that drifts fails there.
 */
const themeFile = (json: unknown) => json as StudioTheme;

/** The sources in stack order, so every theme colors the same source with its own first color, second color and so on. */
export const ELECTRICITY_SOURCES = ['Coal', 'Gas', 'Nuclear', 'Renewables', 'Other'] as const;

/** Where the chart's rows come from: the figure's one Source line (the renders carry none). */
export const THEMES_SOURCE = { label: OPENDATA_SOURCE, url: OPENDATA_DATASET_URL };

/** The chart every theme draws: share of electricity by source in seven countries, 2024. */
export const themesChart: ChartSpec = {
  mark: 'bar',
  data: countryElectricityShare.map((row) => ({ ...row })),
  encoding: {
    y: { field: 'country', type: 'nominal', sort: null },
    x: {
      field: 'share',
      type: 'quantitative',
      stack: 'zero',
      format: '.0f',
      scale: { domain: [0, 100] },
      axis: { title: 'Share of electricity · %' },
    },
    color: {
      field: 'source',
      type: 'nominal',
      scale: { domain: [...ELECTRICITY_SOURCES] },
    },
  },
  // Inside only: a segment too narrow for its number goes unlabelled instead of spilling over its neighbour.
  labels: { placement: 'inside', format: '.0f' },
  fields: { share: { measure: 'electricity-share', unit: '%', representation: 'percent' } },
  chrome: {
    title: 'France runs on nuclear, India on coal',
    subtitle: 'Share of electricity by source, 2024',
  },
  watermark: false,
};

/** The three themes, left to right. */
export const THEME_DEMOS: readonly ThemeDemo[] = [
  {
    kind: 'built-in',
    id: 'broadsheet',
    name: 'Broadsheet',
    note: 'Built into the editor',
  },
  {
    kind: 'file',
    file: themeFile(quarterly),
    path: 'src/landing/themes/quarterly.theme.json',
    name: quarterly.name,
    note: 'quarterly.theme.json',
  },
  {
    kind: 'file',
    file: themeFile(loud),
    path: 'src/landing/themes/loud.theme.json',
    name: loud.name,
    note: 'loud.theme.json',
  },
];

/** The section's lede, beside its heading. */
export const THEMES_LEDE =
  'A theme sets the fonts, colors and spacing of every chart that uses it. Themes are saved in each browser, so you share one as a file that everyone on the desk imports.';

/**
 * The width each render is drawn at and shown at, never scaled: it fits a
 * 390px phone's column and four of the twelve columns from 1280px, so the
 * charts' smallest text stays at its 11px.
 */
export const THEME_RENDER_WIDTH = 340;
