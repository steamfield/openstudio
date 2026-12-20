/**
 * Draws a published chart's script-free fallback PNG with OpenChart's static renderer, framed the
 * way the editor frames its Download embed fallback. A table too tall for one image becomes a
 * labelled excerpt of its first page, and the raster stays inside the canvas area and file caps.
 */
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import {
  createFontMeasure,
  renderStaticPNG,
  type StaticFont,
} from '@opendata-ai/openchart-vanilla/static-png';
import type { EmbedFolderInput } from '@openstudio/core/embed-folder';
import { ProjectFormatError } from '@openstudio/core/errors';
import { exportFrame } from '@openstudio/core/export-frame';
import {
  DEFAULT_IMAGE_OPTIONS,
  largestScale,
  MAX_CANVAS_AREA,
} from '@openstudio/core/export-options';
import { measureFor } from '@openstudio/core/render-report/measure';
import { svgBounds } from '@openstudio/core/render-report/svg-bounds';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import {
  TableImageSizeError,
  tableExcerpt,
  verifyTableImage,
} from '@openstudio/core/table/static-image';

/** The largest fallback PNG a published version may carry. */
export const MAX_FALLBACK_BYTES = 10 * 1024 * 1024;

/** How the fallback is drawn: its CSS width, dark or light, and every face the reader gets. */
export interface FallbackOptions {
  width: number;
  darkMode: 'off' | 'force';
  fonts: StaticFont[];
  /** Defaults to {@link MAX_FALLBACK_BYTES}. */
  maxBytes?: number;
}

/** A spec already framed to the host it is drawn in. */
interface DrawingFrame {
  spec: SupportedSpec;
  width: number;
  height?: number;
  /** Rows a paginated table draws, when fewer than its data holds. */
  drawnRows?: number;
}

/**
 * Renders the fallback PNG with its CSS size, at 2x when the canvas area and file cap allow it and
 * at 1x otherwise.
 *
 * @throws {ProjectFormatError} When the drawing exceeds the canvas area at 1x, or the PNG is over
 * the file cap at 1x.
 * @throws {StaticFontError} When a supplied face cannot be decoded.
 */
export async function renderFallback(
  spec: SupportedSpec,
  options: FallbackOptions,
): Promise<EmbedFolderInput['fallback']> {
  try {
    return await drawFallback(exportFrame(spec, DEFAULT_IMAGE_OPTIONS, options.width), options);
  } catch (error) {
    // Either the row count or the drawn height can rule out the whole table.
    const table = tableOf(spec);
    if (!table || !(error instanceof TableImageSizeError)) throw error;
    const { excerpt, frame } = tableExcerpt(table, options.width);
    return { ...(await drawFallback(frame, options)), excerpt };
  }
}

async function drawFallback(
  frame: DrawingFrame,
  options: FallbackOptions,
): Promise<EmbedFolderInput['fallback']> {
  const spec = pinnedHeight(frame);
  const { width, height } = layoutBounds(spec, frame, options);
  const largest = largestScale(Math.ceil(width), Math.ceil(height));
  if (!largest)
    throw new ProjectFormatError(
      `This chart is too large to publish: its fallback image exceeds ${MAX_CANVAS_AREA} pixels. Make the chart smaller.`,
    );
  const maxBytes = options.maxBytes ?? MAX_FALLBACK_BYTES;
  const draw = (scale: number) =>
    renderStaticPNG(spec, {
      width,
      height,
      scale,
      darkMode: options.darkMode,
      fonts: options.fonts,
    });
  let bytes = await draw(Math.min(2, largest));
  if (bytes.length > maxBytes && largest > 1) bytes = await draw(1);
  if (bytes.length > maxBytes)
    throw new ProjectFormatError(
      `This chart is too large to publish: its fallback image is over ${maxBytes / 1024 / 1024} MB. Make the chart smaller.`,
    );
  return { bytes, width, height: Math.ceil(height) };
}

/** A map's host height becomes its own, so the PNG's taller canvas doesn't stretch the plot. */
function pinnedHeight({ spec, height }: DrawingFrame): SupportedSpec {
  if (height === undefined || tableOf(spec) || ('height' in spec && spec.height !== undefined))
    return spec;
  return { ...spec, height };
}

/** The drawn size, chrome included, measured with the same faces the PNG outlines. */
function layoutBounds(spec: SupportedSpec, frame: DrawingFrame, options: FallbackOptions) {
  const svg = renderStaticSVG(structuredClone(spec), {
    width: frame.width,
    height: frame.height,
    darkMode: options.darkMode,
    measureText: measureFor(spec, createFontMeasure(options.fonts)),
  });
  const table = tableOf(spec);
  if (!table) return svgBounds(svg);
  return verifyTableImage(table, frame.width, svg, frame.drawnRows);
}
