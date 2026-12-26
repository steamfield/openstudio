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

/** Reports overlapping labels for each visible band axis at this chart height. */
export function labelWarnings(chart: ChartSpec, layout: ChartLayout): SizeReport['checks'] {
  if (!verticalBands(chart)) return [];
  const { facet, dimensions } = layout;
  const rows = facet ? Math.ceil(facet.panels.length / facet.columns) : 1;
  const plots = facet?.panels ?? [layout];
  return plots.flatMap((plot) => {
    const axis = plot.axes.y;
    if (!axis) return [];
    const extra = extraHeight(axis, plot.area.height);
    if (!extra) return [];
    const required = Math.max(minimumHeight(chart), dimensions.height + rows * extra);
    const count = axis.ticks.length;
    const subject =
      'header' in plot
        ? `Panel ${JSON.stringify(plot.header.text)} has ${count} category labels that`
        : `${count} category labels`;
    return [
      {
        code: 'labels.overlap',
        severity: 'warning',
        path: '/encoding/y',
        message: `${subject} overlap at ${dimensions.height} px high. ${advice(required)}`,
      },
    ];
  });
}
