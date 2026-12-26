/** Output geometry belongs to the drawing. The raster cap applies after layout. */
import { largestScale } from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import { type Frame, imageFrame, type Requested } from '@openstudio/core/render-report/frames';
import type { MeasureText } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';

/** Gives core's project-only playback and layout checks a temporary width, never saved. */
export function atFolderWidth(project: StudioProject, width?: number): StudioProject {
  const { spec } = project;
  if (width === undefined || ('type' in spec && spec.type === 'table') || spec.width !== undefined)
    return project;
  return { ...project, spec: { ...spec, width } };
}

/**
 * Sizes a chart picture without forcing a fixed height or putting a width on a table spec.
 * @throws {OperationInputError} When the requested destination cannot be compiled.
 * @throws {TableImageSizeError} When a table exceeds the image budget.
 */
export function pictureFrame(
  project: StudioProject,
  request: Requested = 'chart',
  measure: MeasureText,
  width?: number,
): Frame {
  if (request !== 'chart' || width === undefined) return imageFrame(project, request, measure);
  if ('type' in project.spec && project.spec.type === 'table')
    return imageFrame(project, reportSizes(project, width)[0], measure);
  return imageFrame(atFolderWidth(project, width), request, measure);
}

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
  const svg = `Layout input ${input} (${mode}). SVG ${w} x ${h} px.`;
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
