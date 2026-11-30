/** Compares authored notes with the engine's drawn notes. */
import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
/** Returns non-empty ids of notes absent from the plot, facet panels and footnotes, in spec order. @throws Never. */
export function unplacedAnnotationIds(chart: ChartSpec, layout: ChartLayout): string[] {
  const placed = new Set([
    ...layout.annotations.map(({ specIndex }) => specIndex),
    ...(layout.facet?.panels.flatMap(({ annotations }) =>
      annotations.map(({ specIndex }) => specIndex),
    ) ?? []),
    ...(layout.chrome.footnotes?.map(({ specIndex }) => specIndex) ?? []),
  ]);
  return (chart.annotations ?? []).flatMap(({ id }, index) =>
    id && !placed.has(index) ? [id] : [],
  );
}
