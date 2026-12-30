/**
 * Renders one social target to its exact PNG: frames the resolved source, draws it off screen
 * through the shared image mount, checks the drawing, rasterizes it at the recipe's density and
 * places it in the final image. The live frame, every download and the assistant's drawings use
 * this one path (RFC 30, "Engine work and proof").
 */

import { ProjectFormatError } from '@openstudio/core/errors';
import { type SocialFrame, socialFrame } from '@openstudio/core/social-frame';
import type { SocialLayout } from '@openstudio/core/social-layout';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { ExportRequest, MountedVisualization } from '@openstudio/mount';
import { drawFrame, type ImageRender } from './image-export';
import {
  checkAdjustments,
  checkCredits,
  checkDrawnCredits,
  checkDrawnSize,
  hasCappedCredit,
  smallKeyText,
  socialNoteWarning,
} from './social-render-checks';
import { placeInFrame } from './social-render-raster';

/**
 * Draws `source` in `target`'s frame and returns the target's PNG at its exact pixel size.
 * `source` already has the target's layout applied; pass that `layout` so its adjustments are
 * checked against the drawing. `onAdvisory` receives one notice, just before the image resolves,
 * for notes covering data or key text below 10 px on a phone 390 px wide. Neither changes the image.
 * @throws {ProjectFormatError} For a table, an unknown or altered target, an unattached bundled
 * map, a drawing that drifted from its size, a dropped or shortened credit line, an adjustment the
 * drawing does not show, or a PNG of the wrong dimensions; each names the target except the map
 * refusal.
 * @throws {DOMException} When `signal` aborts or drawing passes the ten-second deadline.
 * @throws {Error} When mounting, drawing, exporting or encoding fails.
 */
export async function renderSocialPng(
  source: SupportedSpec,
  target: SocialTarget,
  render: ImageRender,
  signal: AbortSignal,
  layout?: SocialLayout,
  onAdvisory?: (message: string) => void,
): Promise<Blob> {
  const frame = socialFrame(source, target);
  const drawn = await drawFrame(frame, signal, render, async (mounted, active, size) => {
    const checked = await checkedFrame(mounted, active, size, frame, target, layout, render, {
      keepSvg: Boolean(onAdvisory),
    });
    const small = onAdvisory && checked.drawing && smallKeyText(target, frame, checked.drawing);
    const chart = await frameRaster(mounted, frame, render, active);
    return {
      chart,
      background: checked.background,
      advisory:
        onAdvisory && [socialNoteWarning(target, mounted.layout), small].filter(Boolean).join(' '),
    };
  });
  const image = await placeInFrame(drawn.chart, frame, target, drawn.background, signal);
  if (drawn.advisory) onAdvisory?.(drawn.advisory);
  return image;
}

/** What {@link renderSocialImages} drew for one target. */
export interface SocialImages {
  /** The target's final PNG, when asked for. */
  png?: Blob;
  /** The engine's SVG of the frame alone, at the frame's logical size, when asked for. */
  svg?: string;
  /** The frame the drawing was laid out in. */
  frame: SocialFrame;
  /** The theme background the final image is filled with. */
  background: string;
}

/**
 * Draws `source` in `target`'s frame once and returns the final PNG, the frame's SVG or both,
 * after the same checks {@link renderSocialPng} makes. The SVG is the engine's markup for the
 * frame alone: the caller places it on the background at the frame's offset.
 * @throws {ProjectFormatError} As {@link renderSocialPng} does.
 * @throws {DOMException} When `signal` aborts or drawing passes the ten-second deadline.
 * @throws {Error} When mounting, drawing, exporting or encoding fails.
 */
export async function renderSocialImages(
  source: SupportedSpec,
  target: SocialTarget,
  render: ImageRender,
  signal: AbortSignal,
  wanted: { png: boolean; svg: boolean },
  layout?: SocialLayout,
): Promise<SocialImages> {
  const frame = socialFrame(source, target);
  const drawn = await drawFrame(frame, signal, render, async (mounted, active, size) => {
    const checked = await checkedFrame(mounted, active, size, frame, target, layout, render, {
      keepSvg: wanted.svg,
    });
    const chart = wanted.png ? await frameRaster(mounted, frame, render, active) : undefined;
    return { ...checked, chart };
  });
  const png = drawn.chart
    ? await placeInFrame(drawn.chart, frame, target, drawn.background, signal)
    : undefined;
  return { png, svg: wanted.svg ? drawn.svg : undefined, frame, background: drawn.background };
}

/**
 * Checks a mounted frame's size, credits and adjustments, and returns its theme background. The
 * engine's SVG comes back when `keepSvg` asks for it or a capped credit needs it checked.
 * @throws {ProjectFormatError} For any failed frame check, naming the target.
 * @throws {DOMException} When `active` aborts while exporting the SVG.
 */
async function checkedFrame(
  mounted: MountedVisualization,
  active: AbortSignal,
  size: { width: number; height: number },
  frame: SocialFrame,
  target: SocialTarget,
  layout: SocialLayout | undefined,
  render: ImageRender,
  { keepSvg }: { keepSvg: boolean },
): Promise<{ background: string; svg?: string; drawing?: Document }> {
  checkDrawnSize(target, frame, size);
  const resolved = mounted.chrome();
  if (!resolved) throw new ProjectFormatError(`${target.name} could not report what it drew.`);
  checkCredits(target, frame.spec, resolved.chrome);
  if (layout) checkAdjustments(target, frame, mounted.layout, layout);
  const capped = hasCappedCredit(frame.spec, resolved.chrome);
  if (!keepSvg && !capped) return { background: resolved.background };
  const svg = await drawnSvg(mounted, exportFonts(render));
  active.throwIfAborted();
  const drawing = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (capped) checkDrawnCredits(target, frame.spec, resolved.chrome, drawing);
  return { background: resolved.background, svg, drawing };
}

/**
 * The frame's chart raster at the recipe's density.
 * @throws {Error} When the export fails or returns text instead of a PNG.
 */
async function frameRaster(
  mounted: MountedVisualization,
  frame: SocialFrame,
  render: ImageRender,
  active: AbortSignal,
): Promise<Blob> {
  const chart = await mounted.export({
    format: 'png',
    scale: frame.density,
    fonts: exportFonts(render),
  });
  active.throwIfAborted();
  if (typeof chart === 'string') throw new Error('The chart exported text instead of a PNG.');
  return chart;
}

function exportFonts(render: ImageRender): ExportRequest['fonts'] {
  return render.fonts?.map(({ bytes, ...font }) => ({ ...font, data: bytes }));
}

/**
 * The engine's SVG for the drawn frame, rendered as the PNG export renders it.
 * @throws {Error} When the export fails or returns something other than SVG text.
 */
async function drawnSvg(
  mounted: MountedVisualization,
  fonts: ExportRequest['fonts'],
): Promise<string> {
  const svg = await mounted.export({ format: 'svg', scale: 1, fonts });
  if (typeof svg !== 'string') throw new Error('The chart exported an image instead of SVG text.');
  return svg;
}
