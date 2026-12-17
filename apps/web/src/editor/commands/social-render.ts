/**
 * Renders one social target to its exact PNG: frames the resolved source, draws it off screen
 * through the shared image mount, checks the drawing, rasterizes it at the recipe's density and
 * places it in the final image. The live frame and every download use this one path (RFC 30,
 * "Engine work and proof").
 */

import { ProjectFormatError } from '@openstudio/core/errors';
import { socialFrame } from '@openstudio/core/social-frame';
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
} from './social-render-checks';
import { placeInFrame } from './social-render-raster';

/**
 * Draws `source` in `target`'s frame and returns the target's PNG at its exact pixel size.
 * `source` already has the target's layout applied; pass that `layout` so its adjustments are
 * checked against the drawing. `smallText` receives one notice, just before the image resolves,
 * when the title, subtitle, axis labels or legend show below 10 px with the image 390 px wide; it
 * is not called otherwise, and the image is the same either way.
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
  smallText?: (message: string) => void,
): Promise<Blob> {
  const frame = socialFrame(source, target);
  const drawn = await drawFrame(frame, signal, render, async (mounted, active, size) => {
    checkDrawnSize(target, frame, size);
    const resolved = mounted.chrome();
    if (!resolved) throw new ProjectFormatError(`${target.name} could not report what it drew.`);
    checkCredits(target, frame.spec, resolved.chrome);
    if (layout) checkAdjustments(target, frame, mounted.layout, layout);
    const fonts = render.fonts?.map(({ bytes, ...font }) => ({ ...font, data: bytes }));
    let small: string | undefined;
    const capped = hasCappedCredit(frame.spec, resolved.chrome);
    if (smallText || capped) {
      const drawing = await drawnSvg(mounted, fonts);
      active.throwIfAborted();
      if (capped) checkDrawnCredits(target, frame.spec, resolved.chrome, drawing);
      if (smallText) small = smallKeyText(target, frame, drawing);
    }
    const chart = await mounted.export({ format: 'png', scale: frame.density, fonts });
    active.throwIfAborted();
    if (typeof chart === 'string') throw new Error('The chart exported text instead of a PNG.');
    return { chart, background: resolved.background, small };
  });
  const image = await placeInFrame(drawn.chart, frame, target, drawn.background, signal);
  if (drawn.small) smallText?.(drawn.small);
  return image;
}

/**
 * The engine's SVG for the drawn frame, rendered as the PNG export renders it.
 * @throws {Error} When the export fails or returns something other than SVG text.
 */
async function drawnSvg(
  mounted: MountedVisualization,
  fonts: ExportRequest['fonts'],
): Promise<Document> {
  const svg = await mounted.export({ format: 'svg', scale: 1, fonts });
  if (typeof svg !== 'string') throw new Error('The chart exported an image instead of SVG text.');
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}
