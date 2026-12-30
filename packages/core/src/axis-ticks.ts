/** Numeric extents reported by the rendered axes. */
import type { ChartLayout } from '@opendata-ai/openchart-core';

/** First and last numeric tick values in drawn order. @throws Never. */
export interface DrawnAxisTicks {
  first: number;
  last: number;
  count: number;
}

/** Numeric tick extents for axes with at least two finite values. @throws Never. */
export type DrawnTicks = Partial<Record<'x' | 'y', DrawnAxisTicks>> & {
  /** Labels the renderer kept, including dates and categories. */
  labels?: Partial<Record<'x' | 'y', number>>;
};

/** Reads numeric tick extents without including dates or categorical ticks. @throws Never. */
export function drawnTicksOf(layout: ChartLayout): DrawnTicks {
  const drawn: DrawnTicks = {};
  for (const axis of ['x', 'y'] as const) {
    // Independent panels have no single range to show in Refine.
    const facet = layout.facet;
    const ticks = facet
      ? facet.sharedScales && facet.panels[0]?.axes[axis]?.ticks
      : layout.axes[axis]?.ticks;
    if (!ticks) continue;
    drawn.labels ??= {};
    drawn.labels[axis] = ticks.filter((tick) => tick.label).length;
    const values = ticks
      .map(({ value }) => value)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (values.length >= 2)
      drawn[axis] = { first: values[0], last: values[values.length - 1], count: values.length };
  }
  return drawn;
}
