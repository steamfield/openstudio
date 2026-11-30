/** Named palettes available in Refine. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
/** Palette choices supplied by the color lane. @throws Never. */
export const PALETTES: readonly { scheme: string | null; name: string }[] = [];
/** Names an authored palette. @throws Error Until implemented. */
export function paletteName(_scheme: string | null): string {
  throw new Error('not implemented');
}
/** Resolves palette swatches. @throws Error Until implemented. */
export function paletteSwatches(_chart: ChartSpec, _scheme: string | null): string[] {
  throw new Error('not implemented');
}
