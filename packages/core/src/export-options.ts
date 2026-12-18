/**
 * Image export options and the pure spec changes they make: size presets, chart only, transparent
 * background, file names and the largest scale a browser canvas can hold (RFC 11).
 */
import { mergeThemeConfig } from '@opendata-ai/openchart-core';
import { withSizeKeyClear } from './geography/size-key';
import { withNamedSymbols } from './geography/symbol-labels';
import type { StudioProject } from './project';
import type { SupportedSpec } from './spec-kind';

/** The largest authored image width or height. */
export const MAX_IMAGE_DIMENSION = 16_384;

/** The largest canvas area every engine draws, WebKit's 4096 by 4096. */
export const MAX_CANVAS_AREA = 16_777_216;

/** A named image size. Width presets keep an authored height; fixed presets set both. */
export type SizePreset =
  | { id: 'chart'; label: 'Chart size' }
  | { id: 'phone' | 'tablet' | 'desktop'; label: string; width: number }
  | { id: 'social' | 'square'; label: string; width: number; height: number };

/** Every preset in the order the Size control lists them, before Custom width. */
export const SIZE_PRESETS: readonly SizePreset[] = [
  { id: 'chart', label: 'Chart size' },
  { id: 'phone', label: 'Phone', width: 320 },
  { id: 'tablet', label: 'Tablet', width: 768 },
  { id: 'desktop', label: 'Desktop', width: 1280 },
  { id: 'social', label: 'Social card', width: 1200, height: 630 },
  { id: 'square', label: 'Square', width: 1080, height: 1080 },
];

/** Options for one image export; not saved with the chart. */
export interface ImageOptions {
  format: 'png' | 'svg' | 'jpg' | 'webp';
  size: { preset: SizePreset['id'] } | { preset: 'custom'; width: number };
  scale: 1 | 2 | 3;
  background: 'theme' | 'transparent';
  chartOnly: boolean;
}

/** Each image format's name as the editor writes it, in the Format control's order. */
export const IMAGE_FORMAT_LABELS: Readonly<Record<ImageOptions['format'], string>> = {
  png: 'PNG',
  svg: 'SVG',
  jpg: 'JPG',
  webp: 'WebP',
};

/** Chart size, 2x, Theme background, PNG, with title and footer. */
export const DEFAULT_IMAGE_OPTIONS: ImageOptions = {
  format: 'png',
  size: { preset: 'chart' },
  scale: 2,
  background: 'theme',
  chartOnly: false,
};

/** Requested dimensions; Chart size leaves both to the preview's render host. */
export function imageSize(options: ImageOptions): { width?: number; height?: number } {
  if (options.size.preset === 'custom') return { width: Math.round(options.size.width) };
  const preset = SIZE_PRESETS.find(({ id }) => id === options.size.preset);
  if (!preset || !('width' in preset)) return {};
  return 'height' in preset
    ? { width: preset.width, height: preset.height }
    : { width: preset.width };
}

/** Authored title text, without the library's placeholder for an untitled chart. */
export function imageTitle(project: StudioProject): string {
  const title = project.spec.chrome?.title;
  const authored = typeof title === 'string' ? title : (title?.text ?? '');
  const fallback = !('type' in project.spec) ? project.spec.title : undefined;
  return authored || (typeof fallback === 'string' ? fallback : (fallback?.text ?? ''));
}

/** One title-based name for image captions and image or data downloads. */
export function imageFileName(project: StudioProject, extension: string): string {
  return fileName(imageTitle(project), extension);
}

/**
 * The spec to draw for an export: fixed sizes with `chromeLayout: 'subtract'`, chrome removed for
 * chart only, a transparent background, symbols no column labels named "Symbol N of M", and a
 * size key placed clear of the map.
 * Leaves everything else equal. @throws Never.
 */
export function imageSpec(spec: SupportedSpec, options: ImageOptions): SupportedSpec {
  const next = withSizeKeyClear(withNamedSymbols(structuredClone(spec)));
  if (options.chartOnly) {
    if (next.chrome) {
      const { eyebrow, title, subtitle, source, byline, footer, ...rest } = next.chrome;
      next.chrome = rest;
    }
    if (!('type' in next)) {
      delete next.title;
      delete next.subtitle;
    }
  }
  if (options.background === 'transparent') {
    next.theme = mergeThemeConfig(next.theme, { colors: { background: 'transparent' } });
  }
  const size = imageSize(options);
  // A table reads width from its host and height from its rows. Neither is a spec option.
  if (size.width === undefined || ('type' in next && next.type === 'table')) return next;
  if (size.height !== undefined) {
    return { ...next, width: size.width, height: size.height, chromeLayout: 'subtract' };
  }
  if (!('type' in next)) {
    if (next.height !== undefined)
      return { ...next, width: size.width, responsive: next.responsive ?? true };
    // Without an authored height, the render host supplies it as before.
    delete next.chromeLayout;
  }
  return { ...next, width: size.width };
}

/** A safe download name from a title, "chart" when empty. @throws Never. */
export function fileName(title: string, extension: string): string {
  const stem =
    title
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'chart';
  const suffix = extension.replace(/[^a-z0-9]/gi, '');
  return suffix ? `${stem}.${suffix}` : stem;
}

/** The largest of 1, 2 and 3 whose scaled area stays within MAX_CANVAS_AREA, or 0. @throws Never. */
export function largestScale(width: number, height: number): 0 | 1 | 2 | 3 {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 0;
  for (const scale of [3, 2, 1] as const) {
    if (width * height * scale * scale <= MAX_CANVAS_AREA) return scale;
  }
  return 0;
}
