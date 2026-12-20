/** Images are drawn by their own off-screen mount at the requested size. */

import { UNATTACHED_EXPORT_REFUSAL } from '@openstudio/core/embed-document';
import { ProjectFormatError } from '@openstudio/core/errors';
import { exportFrame } from '@openstudio/core/export-frame';
import {
  DEFAULT_IMAGE_OPTIONS,
  type ImageOptions,
  imageFileName,
  largestScale,
} from '@openstudio/core/export-options';
import { isUnattached } from '@openstudio/core/geography/predicates';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { tableImageScope, verifyTableImage } from '@openstudio/core/table/static-image';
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

export interface ImageMeasurement {
  width: number;
  height: number;
  table?: { svg: string; scope: string };
}

export interface ImageRender {
  darkMode: ReturnType<typeof exportDarkMode>;
  fonts?: ThemeAssetFont[];
}

export type ImageReader<T> = (
  mounted: ReturnType<typeof mountVisualization>,
  signal: AbortSignal,
  measurement: ImageMeasurement,
) => Promise<T> | T;

/**
 * Owns an abortable off-screen mount; even a draw that never signals ends after ten seconds.
 * Every image, measurement and embed fallback draws here, so none draws the saved placeholder.
 * @throws {ProjectFormatError} {@link UNATTACHED_EXPORT_REFUSAL} for a bundled map
 * whose boundaries are not attached, or a table that cannot be drawn completely.
 * @throws {DOMException} On cancellation or the ten-second rendering deadline.
 * @throws {Error} When mounting, drawing or the supplied reader fails.
 */
export async function withImage<T>(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
  render: ImageRender,
  read: ImageReader<T>,
): Promise<T> {
  return withDrawing(spec, options, previewWidth, signal, { ...render, target: 'image' }, read);
}

/** Measure the same initial page and controls mounted in a live embed.
 * @throws {Error} When the mount fails, times out or is cancelled.
 */
export function measureEmbed(
  spec: SupportedSpec,
  width: number,
  signal: AbortSignal,
  render: ImageRender,
) {
  return withDrawing(
    spec,
    DEFAULT_IMAGE_OPTIONS,
    width,
    signal,
    { ...render, target: 'iframe' },
    (_, _signal, size) => size,
  );
}

async function withDrawing<T>(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
  render: ImageRender & { target: 'image' | 'iframe' },
  read: ImageReader<T>,
): Promise<T> {
  signal.throwIfAborted();
  refuseUnattached(spec);
  const frame = exportFrame(spec, options, Math.round(previewWidth), render.target);
  return mountFrame(
    frame,
    signal,
    render,
    (mounted, active) =>
      render.target === 'iframe'
        ? mounted.size()
        : imageDimensions(mounted, spec, frame.width, active, render.fonts),
    read,
  );
}

/** A drawing already resolved to the size its host is mounted at. */
export interface DrawingFrame {
  spec: SupportedSpec;
  width: number;
  /** Left to the rendered content when absent. */
  height?: number;
  /** Expected rows for an embed excerpt. Other images must show the complete table. */
  drawnRows?: number;
}

/**
 * Mounts a drawing that is already framed, such as an exact social frame, in the same abortable
 * off-screen host as every image, and measures it as drawn.
 * @throws {ProjectFormatError} {@link UNATTACHED_EXPORT_REFUSAL} for a bundled map
 * whose boundaries are not attached, or a table that cannot be drawn completely.
 * @throws {DOMException} On cancellation or the ten-second rendering deadline.
 * @throws {Error} When mounting, drawing or the supplied reader fails.
 */
export function drawFrame<T>(
  frame: DrawingFrame,
  signal: AbortSignal,
  render: ImageRender,
  read: ImageReader<T>,
): Promise<T> {
  signal.throwIfAborted();
  refuseUnattached(frame.spec);
  return mountFrame(
    frame,
    signal,
    render,
    (mounted, active) =>
      imageDimensions(mounted, frame.spec, frame.width, active, render.fonts, frame.drawnRows),
    read,
  );
}

/** Owns the host, fonts, deadline and cleanup for one off-screen drawing. */
async function mountFrame<T>(
  { spec, width, height }: DrawingFrame,
  signal: AbortSignal,
  render: ImageRender,
  measure: (
    mounted: ReturnType<typeof mountVisualization>,
    signal: AbortSignal,
  ) => Promise<ImageMeasurement> | ImageMeasurement,
  read: ImageReader<T>,
): Promise<T> {
  const host = document.createElement('div');
  host.className = 'studio-chart font-chart';
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${width}px`,
    height: height === undefined ? '' : `${height}px`,
  });
  const registration = await registerFonts(render.fonts ?? []);
  document.body.append(host);
  try {
    signal.throwIfAborted();
    const mounted = mountVisualization(host, spec, {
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
          const measurement = await measure(mounted, active);
          active.throwIfAborted();
          return read(mounted, active, measurement);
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
async function imageDimensions(
  mounted: ReturnType<typeof mountVisualization>,
  spec: SupportedSpec,
  width: number,
  signal: AbortSignal,
  fonts: ThemeAssetFont[] = [],
  drawnRows?: number,
): Promise<ImageMeasurement> {
  const table = tableOf(spec);
  if (!table) return mounted.size();
  const exported = await mounted.export({
    format: 'svg',
    scale: 1,
    fonts: fonts.map(({ bytes, ...font }) => ({ ...font, data: bytes })),
  });
  signal.throwIfAborted();
  const contents = typeof exported === 'string' ? exported : await exported.text();
  const bounds = verifyTableImage(table, width, contents, drawnRows);
  if (drawnRows !== undefined) return bounds;
  return {
    width: bounds.width,
    height: bounds.height,
    table: { svg: contents, scope: tableImageScope(table, width) },
  };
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
  render: ImageRender,
) {
  return withImage(spec, options, previewWidth, signal, render, (_, _signal, size) => size);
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
 * whose boundaries are not attached, or a table that cannot be drawn completely.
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
    async (mounted, signal, { width, height, table }) => {
      const maximum = options.format === 'svg' ? 3 : largestScale(width, height);
      if (options.format !== 'svg' && options.scale > maximum)
        throw new ImageTooLargeError(maximum);
      const exported =
        options.format === 'svg' && table
          ? table.svg
          : await mounted.export({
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
