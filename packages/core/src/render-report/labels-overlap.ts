/** Checks the spacing of the category labels drawn down each plot. */
import {
  type AxisLayout,
  type ChartLayout,
  type ChartSpec,
  resolveMarkType,
} from '@opendata-ai/openchart-core';
import { CHART_HEIGHT_RANGE, minimumHeight } from '../operations/layout';
import type { SizeReport } from './report';

const HEIGHT_STEP = 10;
// Subtracting fractional tick positions can make an exact fit look slightly too tight.
const PIXEL_TOLERANCE = 1e-6;

// OpenChart resolves these marks' categorical Y scales to bands by default.
// Panel layouts expose tick positions but do not include the resolved scale type.
const BAND_MARKS = new Set(['bar', 'rect', 'beeswarm', 'range', 'circle', 'lollipop']);

function verticalBands(chart: ChartSpec): boolean {
  const y = chart.encoding.y;
  if (y?.type !== 'nominal' && y?.type !== 'ordinal') return false;
  const scale = y.scale?.type;
  if (scale && scale !== 'ordinal') return scale === 'band';
  return BAND_MARKS.has(resolveMarkType(chart.mark));
}

function extraHeight(axis: AxisLayout, height: number): number {
  const { ticks, tickLabelStyle } = axis;
  if (ticks.length < 2) return 0;
  const positions = ticks.map((tick) => tick.position).sort((a, b) => a - b);
  let gap = Infinity;
  for (let i = 1; i < positions.length; i++) {
    gap = Math.min(gap, positions[i] - positions[i - 1]);
  }
  const line = tickLabelStyle.fontSize * tickLabelStyle.lineHeight;
  // Band spacing scales with plot height, including any authored band padding.
  return gap + PIXEL_TOLERANCE < line ? height * (line / gap - 1) : 0;
}

function advice(required: number): string {
  const height = Math.ceil((required - PIXEL_TOLERANCE) / HEIGHT_STEP) * HEIGHT_STEP;
  const max = CHART_HEIGHT_RANGE.max;
  return height > max
    ? `Even ${max} px with layout.setHeight is too short. Keep fewer rows with recipe.setFilter.`
    : `Use layout.setHeight with ${height} px or keep fewer rows with recipe.setFilter.`;
}

/** Names what overlaps: the chart's labels, one panel's, or how many panels' beside the first. */
function subjectOf(crowded: readonly { count: number; panel?: string }[]): string {
  const [{ count, panel }] = crowded;
  if (panel === undefined) return `${count} category labels`;
  const name = JSON.stringify(panel);
  return crowded.length === 1
    ? `Panel ${name} has ${count} category labels that`
    : `${crowded.length} panels, starting with ${name}, have category labels that`;
}

/** Reports overlapping labels on the visible band axes once, with a height that clears them all. */
export function labelWarnings(chart: ChartSpec, layout: ChartLayout): SizeReport['checks'] {
  if (!verticalBands(chart)) return [];
  const { facet, dimensions } = layout;
  const rows = facet ? Math.ceil(facet.panels.length / facet.columns) : 1;
  const plots = facet?.panels ?? [layout];
  const crowded = plots.flatMap((plot) => {
    const axis = plot.axes.y;
    const extra = axis ? extraHeight(axis, plot.area.height) : 0;
    if (!axis || !extra) return [];
    const panel = 'header' in plot ? plot.header.text : undefined;
    return [{ count: axis.ticks.length, extra, panel }];
  });
  if (!crowded.length) return [];
  const extra = Math.max(...crowded.map((plot) => plot.extra));
  const required = Math.max(minimumHeight(chart), dimensions.height + rows * extra);
  return [
    {
      code: 'labels.overlap',
      severity: 'warning',
      path: '/encoding/y',
      message: `${subjectOf(crowded)} overlap at ${dimensions.height} px high. ${advice(required)}`,
    },
  ];
}
