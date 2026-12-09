/**
 * The docs home's charts, drawn at build time as static SVG. The lead is the
 * chart "Make your first chart" ends on, made by replaying the walkthrough's
 * operations. Each chart types cell draws one project from its gallery group:
 * a reference sample, or a sample (or the walkthrough's table) changed through
 * the editor's operations, with its own title, notes and attribution cleared
 * so the cell's heading names it. Both themes are drawn and the stylesheet
 * shows the one the page is in, since the home has no island to switch them.
 */

import { FIRST_CHART_END_CALLS } from '../../../docs-demos/get-started/first-chart';
import { start } from '../../../docs-demos/get-started/first-chart-project';
import type { GalleryGroup } from '../../../lib/studio-chart-types';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StaticSvgOptions,
  type StudioProject,
  sampleProject,
  staticSvg,
} from '../../../lib/studio-demo';

/** Thrown at build time when an operation refuses one of the docs home's charts. */
export class DocsHomeChartError extends Error {
  override name = 'DocsHomeChartError';
}

/** One chart drawn for both themes. */
export type ThemedSvg = { light: string; dark: string };

function apply(project: StudioProject, calls: readonly OperationCall[], what: string) {
  const context = demoContext('docs-home');
  return calls.reduce((current, call) => {
    const result = runOperation(current, call, context);
    if (!result.ok) {
      throw new DocsHomeChartError(
        `src/components/docs/home/home-charts.ts: ${call.name} refused ${what}: ${result.message}`,
      );
    }
    return result.project;
  }, project);
}

function themed(project: StudioProject, options: StaticSvgOptions): ThemedSvg {
  const prefix = options.idPrefix ?? 'docs-home';
  return {
    light: staticSvg(project, { ...options, darkMode: 'off', idPrefix: `${prefix}-light` }),
    dark: staticSvg(project, { ...options, darkMode: 'force', idPrefix: `${prefix}-dark` }),
  };
}

/** The walkthrough's last state: the titled MetroBike line chart with the student pass highlighted. */
export function leadProject(): StudioProject {
  return apply(start(), FIRST_CHART_END_CALLS, 'the lead chart');
}

/**
 * The lead chart at the widths it is shown, so no width scales its labels below
 * the size OpenChart set them: a phone's, a tablet's column, and the desktop's.
 */
export function leadCharts(): { phone: ThemedSvg; tablet: ThemedSvg; wide: ThemedSvg } {
  const project = leadProject();
  return {
    phone: themed(project, { width: 360, idPrefix: 'docs-home-lead-phone' }),
    tablet: themed(project, { width: 600, idPrefix: 'docs-home-lead-tablet' }),
    wide: themed(project, { width: 880, idPrefix: 'docs-home-lead-wide' }),
  };
}

const choose = (type: string): OperationCall => ({ name: 'chartType.choose', input: { type } });

/** The editor's Sum fix for repeated categories: total the trips of each pass type. */
const SUM_TRIPS_BY_PASS: readonly OperationCall[] = [
  choose('table'),
  { name: 'data.setSummary', input: { groupby: ['Pass'], field: 'Trips', op: 'sum' } },
];

/** Clears the chart's own words and the attribution, so the cell's heading names it. */
const BARE: readonly OperationCall[] = [
  ...(['title', 'subtitle', 'source', 'byline', 'footer'] as const).map(
    (key): OperationCall => ({ name: 'text.set', input: { key, text: '' } }),
  ),
  { name: 'layout.setWatermark', input: { watermark: false } },
];

/**
 * The size every cell is drawn at: a 3:2 tile at a phone's width. The grid
 * shows cells between about 300 and 440px wide, so a chart's labels never
 * shrink much below the size OpenChart set them.
 */
export const TILE = { width: 360, height: 240 } as const;

/**
 * What each gallery group's cell draws. The record's type makes a new gallery
 * group fail to compile until it has a cell. The table shows three rows: a
 * table is as tall as its rows, and at this width it shows its first columns in full.
 */
export const CELL_DRAWS: Readonly<Record<GalleryGroup, () => StudioProject>> = {
  Bars: () => sampleProject('change'),
  Columns: () => apply(sampleProject('narrative'), [choose('stacked-column')], 'Columns'),
  'Lines and areas': () => sampleProject('composition'),
  'Parts of a whole': () =>
    apply(start(), [...SUM_TRIPS_BY_PASS, choose('donut')], 'Parts of a whole'),
  Distribution: () => apply(sampleProject('distribution'), [choose('histogram')], 'Distribution'),
  Correlation: () => apply(sampleProject('change'), [choose('point')], 'Correlation'),
  'Tables and maps': () =>
    apply(
      sampleProject('table'),
      [{ name: 'table.setRowsPerPage', input: { rowsPerPage: 3 } }],
      'Tables and maps',
    ),
};

/** A cell's project with its words and attribution cleared, ready to draw. */
export function cellProject(group: GalleryGroup): StudioProject {
  return apply(CELL_DRAWS[group](), BARE, group);
}

/** A cell's chart for both themes. */
export function cellChart(group: GalleryGroup, idPrefix: string): ThemedSvg {
  return themed(cellProject(group), { ...TILE, idPrefix });
}
