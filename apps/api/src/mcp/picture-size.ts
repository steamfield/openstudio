/** Output geometry belongs to the drawing. The raster cap applies after layout. */
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import type { Frame } from '@openstudio/core/render-report/frames';

type Box = { width: number; height: number };

/** Parse the actual SVG viewport before rasterizing.
 * @throws {StaticPNGError} When either dimension is absent or invalid.
 */
export function svgBounds(svg: string): Box {
  const matches = /\bviewBox="0 0 ([\d.e+-]+) ([\d.e+-]+)"/.exec(svg);
  const width = Number(matches?.[1]),
    height = Number(matches?.[2]);
  if (!Number.isFinite(width) || width <= 0)
    throw new StaticPNGError('The chart has no positive, finite image width.');
  if (!Number.isFinite(height) || height <= 0)
    throw new StaticPNGError('The chart has no positive, finite image height.');
  return { width, height };
}

/** The MCP renderer caps the longer side, retaining up to two pixels per layout pixel. */
export function pngScale({ width, height }: Box): number {
  return Math.min(2, 1568 / Math.max(width, height));
}

/** The SVG rounds geometry to three decimals. Browser canvas dimensions truncate at each scale. */
export function pictureSize(frame: Frame, bounds: Box, step = false): string {
  const { width, height } = frame.dimensions;
  const w = Number(bounds.width.toFixed(3)),
    h = Number(bounds.height.toFixed(3));
  const mode = { auto: 'automatic height', rows: 'row height', fixed: 'fixed' }[frame.mode];
  const input =
    frame.mode === 'rows' ? `${width} px wide` : `${width} x ${Number(height.toFixed(3))} px`;
  const svg = `Layout input ${input} (${mode}). SVG ${w} x ${h} px.`;
  if (step) return svg;
  const scale = pngScale({ width: w, height: h });
  return `${svg} Browser PNG at 1x ${Math.trunc(w)} x ${Math.trunc(h)} px. MCP PNG ${Math.round(w * scale)} x ${Math.round(h * scale)} px.`;
}
