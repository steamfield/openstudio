/** A width-only export starts in an empty host. Its height grows to fit the chart furniture. */
import type { ChartLayout } from '@opendata-ai/openchart-core';
import { facetMinHeight, legendGap } from '@opendata-ai/openchart-engine';

// OpenChart's vanilla mount uses 400 pixels for the plot, axes and padding together.
// The mounted and static implementations are checked against a downloaded PNG.
const PLOT_HEIGHT = 400;

function nextHeight(layout: ChartLayout, width: number): number {
  const { chrome, metrics, facet } = layout;
  let reserved = chrome.topHeight + chrome.bottomHeight;
  for (const legend of layout.legends ?? [layout.legend]) {
    if (legend?.position !== 'top') continue;
    const occupiesSpace =
      legend.type === 'continuous' || legend.type === 'size'
        ? legend.bounds.height > 0
        : 'entries' in legend && legend.entries.length > 0;
    if (occupiesSpace) reserved += legend.bounds.height + legendGap(width);
  }
  if (facet)
    reserved += Math.max(
      0,
      facetMinHeight(facet.panels.length, facet.columns) - (PLOT_HEIGHT - reserved),
    );
  // Chrome in grow mode reserves its own extra space in the rendered SVG.
  if (chrome.grownHeight !== undefined)
    reserved += (chrome.noteBandHeight ?? 0) - chrome.grownHeight;
  return PLOT_HEIGHT + Math.max(0, reserved + (metrics?.height ?? 0));
}

/**
 * Resolve an automatic chart or settled sequence frame like OpenChart's createChartSizer.
 * One extra pass allows chrome suppressed at the first height to become visible again.
 * @throws When the supplied compiler cannot resolve the requested chart or step.
 */
export function automaticHeight(width: number, compile: (height: number) => ChartLayout): number {
  const first = nextHeight(compile(PLOT_HEIGHT), width);
  return first === PLOT_HEIGHT ? first : nextHeight(compile(first), width);
}
