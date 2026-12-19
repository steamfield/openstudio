/**
 * Draws the open chart for the editor assistant to look at: the ordinary image at the preview's
 * width, or one social size's exact frame with its saved adjustments. Drawing goes through the
 * same off-screen mount and social frame path as the image downloads, and nothing is downloaded,
 * changed or left mounted. A drawing is refused when the chart, its preview year or the tab's
 * ownership changes while it draws, so the assistant never sees a stale picture.
 */
import { ProjectFormatError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { requireCurrentRows } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { resolveSocialSpec } from '@openstudio/core/social-layout';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { MountedVisualization } from '@openstudio/mount';
import { readableSvg, socialSvg } from './assistant-svg';
import type { CommandDeps } from './commands';
import { type ImageRender, withImage } from './image-export';
import { renderSocialImages } from './social-render';

/** The formats the assistant can ask for. */
export type AssistantRenderFormat = 'png' | 'svg' | 'both';

const FORMATS: readonly string[] = ['png', 'svg', 'both'] satisfies AssistantRenderFormat[];

/** One drawing for the assistant. */
export interface AssistantRendering {
  /** Pixel width: the PNG's width, and the SVG's. */
  width: number;
  /** Pixel height: the PNG's height, and the SVG's. */
  height: number;
  /** The PNG's bytes in base64, without a `data:` prefix, when PNG was asked for. */
  pngBase64?: string;
  /** Standalone SVG markup when SVG was asked for. */
  svg?: string;
}

/**
 * The most one render returns, counting the base64 PNG and the SVG's UTF-8 bytes together. Two
 * renders still fit under the assistant proxy's 4 MiB request ceiling with room for the rest.
 */
export const MAX_RENDER_BYTES = 2 * 1024 * 1024;

/** A drawing before encoding. */
interface Drawn {
  width: number;
  height: number;
  png?: Blob;
  svg?: string;
}

/**
 * Draws `source`, the caller's current image source (`selectImageSource`), for the assistant.
 * With no `target` it draws the ordinary image at the preview's width; with one it draws that
 * social size's exact frame, background, inset and saved adjustments. The caller checks the
 * member may share images and that `target` is in the social catalog.
 * @throws {ProjectFormatError} For a format other than png, svg or both, a chart without data or
 * with rows that need preparing again, a table at a social size, an invalid social size, a
 * drawing the frame checks refuse, a result over {@link MAX_RENDER_BYTES}, or a chart, preview
 * year or ownership that changed while drawing.
 * @throws {DOMException} When `signal` or the chart's export session aborts, with its reason, or
 * drawing passes the ten-second deadline.
 * @throws {Error} When mounting, drawing, exporting or encoding fails.
 */
export async function renderAssistantChart(
  deps: CommandDeps,
  target: SocialTarget | undefined,
  format: AssistantRenderFormat,
  signal: AbortSignal,
  render: ImageRender,
  source: SupportedSpec,
): Promise<AssistantRendering> {
  if (!FORMATS.includes(format)) throw new ProjectFormatError('Ask for png, svg or both.');
  const active = AbortSignal.any([deps.chartExports.signal, signal]);
  const ensureCurrent = currentGuard(deps, active);
  ensureCurrent();
  const state = deps.getState();
  const project = requireCurrentRows(state.history.present);
  if (!source.data.length) throw new ProjectFormatError('Add data to the chart before drawing it.');
  const wanted = { png: format !== 'svg', svg: format !== 'png' };
  const drawn = target
    ? await drawSocial(project, source, target, wanted, render, active)
    : await drawPreview(source, state.previewWidth, wanted, render, active);
  ensureCurrent();
  const rendering = await encoded(drawn);
  ensureCurrent();
  return rendering;
}

/**
 * A check that throws once the drawing no longer matches what the editor shows: the signal
 * aborted, the tab lost the chart, or the chart or its preview year changed since it was made.
 * @throws {DOMException} With the abort reason, when `active` aborted.
 * @throws {ProjectFormatError} When ownership, the chart or the preview year changed.
 */
function currentGuard(deps: CommandDeps, active: AbortSignal): () => void {
  const start = deps.getState();
  return () => {
    active.throwIfAborted();
    const now = deps.getState();
    if (now.access !== 'owner')
      throw new ProjectFormatError('This tab no longer edits the chart, so it was not drawn.');
    if (now.history.present !== start.history.present || now.previewYear !== start.previewYear)
      throw new ProjectFormatError('The chart changed while it was drawing. Draw it again.');
  };
}

/**
 * The ordinary image at the preview's width, as Download image draws it at 1x.
 * @throws As {@link withImage} does.
 */
function drawPreview(
  source: SupportedSpec,
  previewWidth: number,
  wanted: { png: boolean; svg: boolean },
  render: ImageRender,
  signal: AbortSignal,
): Promise<Drawn> {
  return withImage(
    source,
    DEFAULT_IMAGE_OPTIONS,
    previewWidth,
    signal,
    render,
    async (mounted, active, { width, height, table }) => {
      const png = wanted.png ? await exportedPng(mounted, render, active) : undefined;
      // A table's measured SVG is already its export.
      const svg = wanted.svg ? (table?.svg ?? (await exportedSvg(mounted, active))) : undefined;
      // The raster's own size wins: it can be a pixel off a fractional measured height.
      const size = png
        ? await pngSize(png)
        : { width: Math.round(width), height: Math.round(height) };
      return { ...size, png, svg: svg && readableSvg(svg, size) };
    },
  );
}

/** Where a PNG's width and height sit: big-endian 32-bit integers in its IHDR chunk. */
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;

/** The pixel size a PNG's header gives, read without decoding the image. */
async function pngSize(png: Blob): Promise<{ width: number; height: number }> {
  const header = new DataView(await png.slice(0, PNG_HEIGHT_OFFSET + 4).arrayBuffer());
  return {
    width: header.getUint32(PNG_WIDTH_OFFSET),
    height: header.getUint32(PNG_HEIGHT_OFFSET),
  };
}

/**
 * The mounted drawing as a 1x PNG with the theme's fonts.
 * @throws {Error} When the export fails or returns text.
 * @throws {DOMException} When `active` aborts.
 */
async function exportedPng(
  mounted: MountedVisualization,
  render: ImageRender,
  active: AbortSignal,
): Promise<Blob> {
  const fonts = render.fonts?.map(({ bytes, ...font }) => ({ ...font, data: bytes }));
  const output = await mounted.export({ format: 'png', scale: 1, fonts });
  active.throwIfAborted();
  if (typeof output === 'string') throw new Error('The chart exported text instead of a PNG.');
  return output;
}

/**
 * The mounted drawing as SVG text, exported without font files.
 * @throws {Error} When the export fails or returns an image.
 * @throws {DOMException} When `active` aborts.
 */
async function exportedSvg(mounted: MountedVisualization, active: AbortSignal): Promise<string> {
  const output = await mounted.export({ format: 'svg', scale: 1 });
  active.throwIfAborted();
  if (typeof output !== 'string') throw new Error('The chart exported an image instead of SVG.');
  return output;
}

/**
 * The social size's frame with the project's saved adjustments for it.
 * @throws As {@link renderSocialImages} does.
 */
async function drawSocial(
  project: StudioProject,
  source: SupportedSpec,
  target: SocialTarget,
  wanted: { png: boolean; svg: boolean },
  render: ImageRender,
  signal: AbortSignal,
): Promise<Drawn> {
  const layout = project.socialLayouts?.find((saved) => saved.target.id === target.id);
  const spec = layout ? resolveSocialSpec(source, layout) : source;
  const drawn = await renderSocialImages(spec, target, render, signal, wanted, layout);
  return {
    width: target.width,
    height: target.height,
    png: drawn.png,
    svg: drawn.svg && socialSvg(drawn.svg, drawn.frame, target, drawn.background),
  };
}

/**
 * The drawing as the assistant receives it, within {@link MAX_RENDER_BYTES}.
 * @throws {ProjectFormatError} When the PNG and SVG together pass the limit.
 */
async function encoded({ width, height, png, svg }: Drawn): Promise<AssistantRendering> {
  const pngLength = png ? Math.ceil(png.size / 3) * 4 : 0;
  const svgLength = svg ? new TextEncoder().encode(svg).length : 0;
  if (pngLength + svgLength > MAX_RENDER_BYTES)
    throw new ProjectFormatError(
      `This drawing needs ${mebibytes(pngLength + svgLength)} MiB, more than the 2 MiB one render can return. Ask for PNG or SVG alone, or a smaller size.`,
    );
  return { width, height, pngBase64: png && (await base64(png)), svg };
}

function mebibytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/** Bytes per `String.fromCharCode` call, below the engine's argument limit. */
const BASE64_CHUNK = 0x8000;

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += BASE64_CHUNK)
    binary += String.fromCharCode(...bytes.subarray(at, at + BASE64_CHUNK));
  return btoa(binary);
}
