/** Reads the engine's unplaced-note indexes. */
import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
/** Returns non-empty ids of unplaced notes in spec order. @throws Never. */
export function unplacedAnnotationIds(chart: ChartSpec, layout: ChartLayout): string[] {
  const unplaced = new Set(layout.unplacedAnnotations);
  return (chart.annotations ?? []).flatMap(({ id }, index) =>
    id && unplaced.has(index) ? [id] : [],
  );
}
