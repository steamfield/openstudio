/** Output geometry belongs to the drawing. The raster cap applies after layout. */
import { largestScale } from '@openstudio/core/export-options';
import type { Frame } from '@openstudio/core/render-report/frames';

type Box = { width: number; height: number };

/** The MCP renderer caps the longer side, retaining up to two pixels per layout pixel. */
export function pngScale({ width, height }: Box): number {
  return Math.min(2, 1568 / Math.max(width, height));
}

/** A fractional side can disappear when the longer side hits the pixel cap. */
export function hasRasterPixels(box: Box): boolean {
  const scale = pngScale(box);
  return Math.round(box.width * scale) >= 1 && Math.round(box.height * scale) >= 1;
}

/** The SVG rounds geometry to three decimals. Browser canvas dimensions truncate at each scale. */
export function pictureSize(frame: Frame, bounds: Box, step = false): string {
  const { width, height } = frame.dimensions;
  const w = Number(bounds.width.toFixed(3)),
    h = Number(bounds.height.toFixed(3));
  const mode = { auto: 'automatic height', rows: 'row height', fixed: 'fixed' }[frame.mode];
  const input =
    frame.mode === 'rows' ? `${width} px wide` : `${width} x ${Number(height.toFixed(3))} px`;
  // A layout check does not encode a file. Tables and settled steps already drew an SVG.
  const projection = step || frame.mode === 'rows' ? '' : 'Projected output · ';
  const svg = `Layout input ${input} (${mode}). ${projection}SVG ${w} x ${h} px.`;
  if (step) return svg;
  const scale = pngScale({ width: w, height: h });
  const browser =
    w >= 1 && h >= 1 && largestScale(w, h)
      ? `${Math.trunc(w)} x ${Math.trunc(h)} px`
      : 'unavailable';
  const mcp =
    hasRasterPixels(frame.dimensions) && hasRasterPixels({ width: w, height: h })
      ? `${Math.round(w * scale)} x ${Math.round(h * scale)} px`
      : 'unavailable';
  return `${svg} Browser PNG at 1x ${browser}. MCP PNG ${mcp}.`;
}
