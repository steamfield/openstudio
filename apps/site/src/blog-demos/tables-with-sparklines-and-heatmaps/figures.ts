import type { TableSpec } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { unemployment } from './data';

/*
 * The table OpenStudio's editor makes from a JSON table document with four columns (State,
 * the October 2026 rate, the change since November 2025 and the twelve monthly rates as a list),
 * after the post's settings: headings, number formats, search on, 10 rows per page, Priority
 * columns + details, sorted by State, and each view's Show as choices. Generated with the real
 * operations on 2026-12-07. The last view also flips the Change colors with `invert` and
 * scales each sparkline to its own row with `domain: 'row'`, which the editor accepts only
 * through View JSON.
 */

const LATEST = 'Oct. 2026';

type Column = TableSpec['columns'][number];

const state: Column = { key: 'State', priority: 1 };
const latest: Column = { key: LATEST, format: '.1f', priority: 1 };
const change: Column = { key: 'Change', label: 'Change since Nov. 2025', format: '+.1f' };
const trend: Column = { key: 'Trend', label: '12 months', priority: 3 };

/** The shared table with `columns`, `pageSize` rows to a page. */
function table(columns: Column[], pageSize = 10): TableSpec {
  return {
    type: 'table',
    data: unemployment.rows.map((row) => ({
      State: row.state,
      [LATEST]: row.rates[row.rates.length - 1],
      // Rounded to the data's one decimal, so 3.5 - 2.7 reads 0.8, not 0.7999999999999998.
      Change: Math.round((row.rates[row.rates.length - 1] - row.rates[0]) * 10) / 10,
      Trend: [...row.rates],
    })),
    columns,
    chrome: {
      title: 'Unemployment rate by state',
      subtitle:
        'Seasonally adjusted, %. Change in percentage points. Lines run from November 2025 to October 2026.',
      source: { text: unemployment.source, href: unemployment.sourceURL },
    },
    search: true,
    pagination: { pageSize },
    mobileLayout: 'priority',
    sort: { column: 'State', direction: 'asc' },
  };
}

export const figures = {
  tableViews: {
    kind: 'toggle',
    groupLabel: 'Show the columns as',
    measure: 'prose',
    views: [
      { label: 'Plain', spec: table([state, latest, change]) },
      { label: 'Heatmap', spec: table([state, { ...latest, heatmap: {} }, change]) },
      { label: 'Bars', spec: table([state, { ...latest, bar: {} }, change]) },
      {
        label: 'Change and trend',
        spec: table(
          [
            state,
            latest,
            { ...change, delta: { invert: true } },
            // Each row on its own scale: one shared 2.0 to 6.7 scale left every line nearly flat.
            { ...trend, sparkline: { domain: 'row' } },
            // Sparkline rows are 15 px taller, so 8 of them fill about the height of 10 plain rows
            // and the figure needs no blank room below the shorter views.
          ],
          8,
        ),
      },
    ],
    caption:
      'Search for your state, then switch views. Heatmap makes the high rates stand out without sorting, Bars lets you compare sizes, and Change and trend shows which way each state moved over the year.',
  },
} satisfies Record<string, BlogFigure>;
