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
  imageSpec,
  largestScale,
  MAX_CANVAS_AREA,
} from '@openstudio/core/export-options';
import { measureFor } from '@openstudio/core/render-report/measure';
import { svgBounds } from '@openstudio/core/render-report/svg-bounds';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { TableImageSizeError, verifyTableImage } from '@openstudio/core/table/static-image';

type TableSpec = NonNullable<ReturnType<typeof tableOf>>;

/** The largest fallback PNG a published version may carry. */
export const MAX_FALLBACK_BYTES = 10 * 1024 * 1024;

/** Rows a table excerpt shows, the same first page the editor's excerpt draws. */
const EXCERPT_ROWS = 5;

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
    const { excerpt, excerptSpec, drawnRows } = tableExcerpt(table);
    return {
      ...(await drawFallback({ spec: excerptSpec, width: options.width, drawnRows }, options)),
      excerpt,
    };
  }
}

/** The first sorted page of a table, its subtitle saying how much of the table it shows. */
function tableExcerpt(table: TableSpec) {
  const shown = Math.min(EXCERPT_ROWS, table.data.length);
  const excerpt = `Excerpt showing ${shown} of ${table.data.length} rows.${table.totalRow ? ' Totals omitted.' : ''}`;
  const subtitle = table.chrome?.subtitle;
  const text = typeof subtitle === 'string' ? subtitle : subtitle?.text;
  const framed = imageSpec(table, DEFAULT_IMAGE_OPTIONS) as TableSpec;
  // The static renderer draws only page 0 of a paginated table, sorted, with no page controls.
  return {
    excerpt,
    drawnRows: shown,
    excerptSpec: {
      ...framed,
      search: false,
      totalRow: false,
      pagination: { pageSize: EXCERPT_ROWS },
      chrome: { ...framed.chrome, subtitle: text ? `${excerpt} ${text}` : excerpt },
    },
  };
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
  // The check counts drawn rows against the data, so an excerpt is checked against its page.
  const drawn =
    frame.drawnRows === undefined
      ? table
      : { ...table, data: table.data.slice(0, frame.drawnRows) };
  return verifyTableImage(drawn, frame.width, svg);
}
