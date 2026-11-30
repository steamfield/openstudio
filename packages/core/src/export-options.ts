/**
 * Image export options and the pure spec changes they make: size presets, chart only, transparent
 * background, file names and the largest scale a browser canvas can hold (RFC 11).
 */
import type { SupportedSpec } from './spec-kind';

/** The largest canvas area every engine draws, WebKit's 4096 by 4096. */
export const MAX_CANVAS_AREA = 16_777_216;

/** A named image size. Width presets leave the height to the engine; fixed presets set both. */
export type SizePreset =
  | { id: 'chart'; label: 'Chart size' }
  | { id: 'phone' | 'tablet' | 'desktop'; label: string; width: number }
  | { id: 'social' | 'square'; label: string; width: number; height: number };

/** Every preset in the order the Size control lists them, before Custom width. */
export const SIZE_PRESETS: readonly SizePreset[] = [];

/** Options for one image export; not saved with the chart. */
export interface ImageOptions {
  format: 'png' | 'svg' | 'jpg';
  size: { preset: SizePreset['id'] } | { preset: 'custom'; width: number };
  scale: 1 | 2 | 3;
  background: 'theme' | 'transparent';
  chartOnly: boolean;
}

/** Chart size, 2x, Theme background, PNG, with title and footer. */
export const DEFAULT_IMAGE_OPTIONS: ImageOptions = {
  format: 'png',
  size: { preset: 'chart' },
  scale: 2,
  background: 'theme',
  chartOnly: false,
};

/**
 * The spec to draw for an export: fixed sizes with `chromeLayout: 'subtract'`, chrome removed for
 * chart only, a transparent background. Leaves everything else equal. @throws Never.
 */
export function imageSpec(
  _spec: SupportedSpec,
  _options: ImageOptions,
  _previewWidth: number,
): SupportedSpec {
  throw new Error('not implemented');
}

/** A safe download name from a title, "chart" when empty. @throws Never. */
export function fileName(_title: string, _extension: string): string {
  throw new Error('not implemented');
}

/** The largest of 1, 2 and 3 whose scaled area stays within MAX_CANVAS_AREA, or 0. @throws Never. */
export function largestScale(_width: number, _height: number): 0 | 1 | 2 | 3 {
  throw new Error('not implemented');
}
