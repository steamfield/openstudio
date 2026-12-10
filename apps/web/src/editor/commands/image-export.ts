/** Images are drawn by their own off-screen mount at the requested size. */

import { UNATTACHED_EXPORT_REFUSAL } from '@openstudio/core/embed-document';
import { ProjectFormatError } from '@openstudio/core/errors';
import {
  type ImageOptions,
  imageFileName,
  imageSize,
  imageSpec,
  largestScale,
} from '@openstudio/core/export-options';
import { isUnattached } from '@openstudio/core/geography/predicates';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { mountVisualization } from '@openstudio/mount';
import { downloadBlob } from '../../shared/download';
import { registerFonts } from '../../themes/fonts';
import { type ThemeAssetFont, themeAssets } from '../../themes/theme-library';

/**
 * Whether this browser's canvas can encode WebP. Safari cannot: it hands back a PNG, which
 * OpenChart refuses, so the editor offers WebP only where it works.
 */
export function canEncodeWebp(): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return canvas.toDataURL('image/webp').startsWith('data:image/webp');
}

/**
 * Refuses an image of a bundled map whose boundaries are not attached, which would draw the saved
 * placeholder. `imageSpec` leaves this to its callers, since the embed runtime also calls it.
 * @throws {ProjectFormatError} {@link UNATTACHED_EXPORT_REFUSAL} for such a map.
 */
function refuseUnattached(spec: SupportedSpec): void {
  if (isUnattached(mapOf(spec)?.geo.features))
    throw new ProjectFormatError(UNATTACHED_EXPORT_REFUSAL);
}

/**
 * Owns an abortable off-screen mount; even a draw that never signals ends after ten seconds.
 * Every image, measurement and embed fallback draws here, so none draws the saved placeholder.
 * @throws {ProjectFormatError} {@link UNATTACHED_EXPORT_REFUSAL} for a bundled map
 * whose boundaries are not attached; nothing is mounted.
 * @throws {DOMException} On cancellation or the ten-second rendering deadline.
 * @throws {Error} When mounting, drawing or the supplied reader fails.
 */
export async function withImage<T>(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
  render: { darkMode: ReturnType<typeof exportDarkMode>; fonts?: ThemeAssetFont[] },
  read: (mounted: ReturnType<typeof mountVisualization>, signal: AbortSignal) => Promise<T> | T,
): Promise<T> {
  signal.throwIfAborted();
  refuseUnattached(spec);
  const size = imageSize(options);
  const host = document.createElement('div');
  host.className = 'studio-chart font-chart';
  if ('type' in spec && spec.type === 'map' && spec.height === undefined)
    host.classList.add('h-map');
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${size.width ?? Math.round(previewWidth)}px`,
    height: size.height === undefined ? '' : `${size.height}px`,
  });
  const registration = await registerFonts(render.fonts ?? []);
  document.body.append(host);
  try {
    signal.throwIfAborted();
    const mounted = mountVisualization(host, imageSpec(spec, options), {
      darkMode: render.darkMode,
      reader: false,
      interaction: 'read',
    });
    const deadline = new AbortController();
    const active = AbortSignal.any([signal, deadline.signal]);
    const timer = setTimeout(
      () =>
        deadline.abort(
          new DOMException('Image rendering timed out after 10 seconds.', 'TimeoutError'),
        ),
      10_000,
    );
    let abort = () => {};
    const aborted = new Promise<never>((_, reject) => {
      abort = () => {
        reject(active.reason);
        mounted.destroy();
        host.remove();
      };
      active.addEventListener('abort', abort, { once: true });
    });
    try {
      return await Promise.race([
        (async () => {
          await mounted.whenDrawn();
          active.throwIfAborted();
          return read(mounted, active);
        })(),
        aborted,
      ]);
    } finally {
      clearTimeout(timer);
      active.removeEventListener('abort', abort);
      mounted.destroy();
    }
  } finally {
    registration.release();
    host.remove();
  }
}

/**
 * Measures the export figure, using the static layout for a table.
 * @throws {DOMException} When cancelled during table export.
 * @throws {Error} When export fails or the table SVG has no valid viewBox.
 */
export async function imageDimensions(
  mounted: ReturnType<typeof mountVisualization>,
  signal: AbortSignal,
  fonts: ThemeAssetFont[] = [],
) {
  if (mounted.kind !== 'table') return mounted.size();
  const exported = await mounted.export({
    format: 'svg',
    scale: 1,
    fonts: fonts.map(({ bytes, ...font }) => ({ ...font, data: bytes })),
  });
  signal.throwIfAborted();
  const contents = typeof exported === 'string' ? exported : await exported.text();
  const svg = new DOMParser().parseFromString(contents, 'image/svg+xml').querySelector('svg');
  const bounds = svg?.viewBox.baseVal;
  if (
    !bounds ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  )
    throw new Error('The exported table SVG has no finite, positive viewBox size.');
  return { width: bounds.width, height: bounds.height };
}

/**
 * Measures the actual layout at the chosen width, including table rows and chart chrome.
 * @throws {DOMException} On cancellation or timeout.
 * @throws {Error} When drawing or measuring fails.
 */
export function measureImage(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
  render: { darkMode: ReturnType<typeof exportDarkMode>; fonts?: ThemeAssetFont[] },
) {
  return withImage(spec, options, previewWidth, signal, render, (mounted, signal) =>
    imageDimensions(mounted, signal, render.fonts),
  );
}

/** A raster export exceeds the browser canvas limit at the requested scale. */
export class ImageTooLargeError extends Error {
  constructor(maximum: number) {
    super(
      maximum === 0
        ? 'Too large at 1x. Choose a smaller size.'
        : `Too large at ${maximum + 1}x. Choose ${maximum}x or smaller.`,
    );
    this.name = 'ImageTooLargeError';
  }
}

/**
 * Downloads an image drawn at the requested size. The caller reports failures.
 * @throws {ProjectFormatError} {@link UNATTACHED_EXPORT_REFUSAL} for a bundled map
 * whose boundaries are not attached; nothing is drawn or downloaded.
 * @throws {ImageTooLargeError} When the requested raster scale exceeds the canvas limit.
 * @throws {DOMException} On cancellation or timeout.
 * @throws {Error} When drawing, measuring or exporting fails.
 */
export async function downloadImageFile(
  project: StudioProject,
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
  themes: ThemeStore,
): Promise<void> {
  const { fonts } = await themeAssets(themes, project);
  await withImage(
    spec,
    options,
    previewWidth,
    signal,
    { darkMode: exportDarkMode(darkModeOf(project)), fonts },
    async (mounted, signal) => {
      const { width, height } = await imageDimensions(mounted, signal, fonts);
      const maximum = options.format === 'svg' ? 3 : largestScale(width, height);
      if (options.format !== 'svg' && options.scale > maximum)
        throw new ImageTooLargeError(maximum);
      const exported = await mounted.export({
        format: options.format,
        fonts: fonts.map(({ bytes, ...font }) => ({ ...font, data: bytes })),
        scale: options.format === 'svg' ? 1 : options.scale,
      });
      signal.throwIfAborted();
      const blob =
        typeof exported === 'string' ? new Blob([exported], { type: 'image/svg+xml' }) : exported;
      downloadBlob(blob, imageFileName(project, options.format));
    },
  );
}
