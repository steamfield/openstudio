/** Reads the engine's unplaced-note indexes. */
import { type ChartLayout, type ChartSpec, getBreakpoint } from '@opendata-ai/openchart-core';

/** Resolved annotation indexes refer to the active replacement array, including an empty one. */
export function annotationsForLayout(chart: ChartSpec, layout: ChartLayout) {
  return (
    chart.overrides?.[getBreakpoint(layout.dimensions.width)]?.annotations ??
    chart.annotations ??
    []
  );
}

/** Returns non-empty ids of unplaced notes in spec order. @throws Never. */
export function unplacedAnnotationIds(chart: ChartSpec, layout: ChartLayout): string[] {
  const unplaced = new Set(layout.unplacedAnnotations);
  return annotationsForLayout(chart, layout).flatMap(({ id }, index) =>
    id && unplaced.has(index) ? [id] : [],
  );
}
