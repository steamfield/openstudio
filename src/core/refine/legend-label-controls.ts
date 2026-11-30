/** Refine controls for legend-label-controls. */
import type { ChartSpec, LegendPosition } from '@opendata-ai/openchart-core';
import type { RefineControl } from './controls';
/** Controls supplied by the owning lane. @throws Never. */
export const LEGEND_LABEL_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {};

/** Reads legend placement. @throws Error Until implemented. */
export function legendPositionOf(_chart: ChartSpec): LegendPosition | 'auto' {
  throw new Error('not implemented');
}
/** Reads legend visibility. @throws Error Until implemented. */
export function legendShownOf(_chart: ChartSpec): 'auto' | 'on' | 'off' {
  throw new Error('not implemented');
}
