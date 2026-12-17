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
import { drawFrame, type ImageRender } from './image-export';
import { checkAdjustments, checkCredits, checkDrawnSize } from './social-render-checks';
import { placeInFrame } from './social-render-raster';

/**
 * Draws `source` in `target`'s frame and returns the target's PNG at its exact pixel size.
 * `source` already has the target's layout applied; pass that `layout` so its adjustments are
 * checked against the drawing.
 * @throws {ProjectFormatError} For a table, an unknown or altered target, an unattached bundled
 * map, a drawing that drifted from its size, a dropped credit line, an adjustment the drawing does
 * not show, or a PNG of the wrong dimensions; each names the target except the map refusal.
 * @throws {DOMException} When `signal` aborts or drawing passes the ten-second deadline.
 * @throws {Error} When mounting, drawing, exporting or encoding fails.
 */
export async function renderSocialPng(
  source: SupportedSpec,
  target: SocialTarget,
  render: ImageRender,
  signal: AbortSignal,
  layout?: SocialLayout,
): Promise<Blob> {
  const frame = socialFrame(source, target);
  const drawn = await drawFrame(frame, signal, render, async (mounted, active, size) => {
    checkDrawnSize(target, frame, size);
    const resolved = mounted.chrome();
    if (!resolved) throw new ProjectFormatError(`${target.name} could not report what it drew.`);
    checkCredits(target, frame.spec, resolved.chrome);
    if (layout) checkAdjustments(target, frame, mounted.layout, layout);
    const chart = await mounted.export({
      format: 'png',
      scale: frame.density,
      fonts: render.fonts?.map(({ bytes, ...font }) => ({ ...font, data: bytes })),
    });
    active.throwIfAborted();
    if (typeof chart === 'string') throw new Error('The chart exported text instead of a PNG.');
    return { chart, background: resolved.background };
  });
  return placeInFrame(drawn.chart, frame, target, drawn.background, signal);
}
