import { ProjectFormatError } from '../errors';

/** Parse the actual SVG viewport before rasterizing.
 * @throws {ProjectFormatError} When either dimension is absent or invalid.
 */
export function svgBounds(svg: string): { width: number; height: number } {
  const matches = /\bviewBox="0 0 ([\d.e+-]+) ([\d.e+-]+)"/.exec(svg);
  const width = Number(matches?.[1]),
    height = Number(matches?.[2]);
  if (!Number.isFinite(width) || width <= 0)
    throw new ProjectFormatError('The chart has no positive, finite image width.');
  if (!Number.isFinite(height) || height <= 0)
    throw new ProjectFormatError('The chart has no positive, finite image height.');
  return { width, height };
}
