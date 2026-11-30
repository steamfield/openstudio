/** Refine controls for color-controls. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { RefineControl } from './controls';
/** Controls supplied by the owning lane. @throws Never. */
export const COLOR_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {};

/** Reads the color mode. @throws Error Until implemented. */
export function colorModeOf(_chart: ChartSpec): 'single' | 'category' | 'series' | 'highlight' {
  throw new Error('not implemented');
}
/** Reads highlighted categories or series. @throws Error Until implemented. */
export function highlightOf(_chart: ChartSpec): string[] {
  throw new Error('not implemented');
}
/** Reads the authored scheme. @throws Error Until implemented. */
export function paletteOf(_chart: ChartSpec): string | null {
  throw new Error('not implemented');
}
