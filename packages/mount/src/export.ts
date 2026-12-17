/** Maps host export requests onto each OpenChart export interface. */
import type { ExportRequest } from './index';
import type { DrawnRenderer } from './renderer';

/** Exports the drawn figure and warns once per missing font family for this mount.
 * @throws {RangeError} When the scale is not a positive finite number.
 * @throws {Error} When a table requests JPG or WebP, or OpenChart cannot export the figure.
 */
export async function exportVisualization(
  renderer: DrawnRenderer,
  request: ExportRequest,
  warned: Set<string>,
): Promise<Blob | string> {
  if (!Number.isFinite(request.scale) || request.scale <= 0)
    throw new RangeError(`Export scale must be a positive number, not ${request.scale}.`);
  const options = {
    dpi: request.scale,
    fonts: request.fonts,
    onFontWarning(warning: { family: string }) {
      if (warned.has(warning.family)) return;
      warned.add(warning.family);
      console.warn(`The export could not embed the ${warning.family} font.`, warning);
    },
  };
  if (renderer.kind === 'table') {
    if (request.format === 'jpg' || request.format === 'webp')
      throw new Error(`Tables do not support ${request.format} export.`);
    const tableOptions = { ...options, state: 'initial' as const };
    return request.format === 'svg'
      ? renderer.instance.export('svg', tableOptions)
      : renderer.instance.export('png', tableOptions);
  }
  if (request.format === 'svg') return renderer.instance.export('svg-with-fonts', options);
  if (request.format === 'png') return renderer.instance.export('png', options);
  if (request.format === 'webp') return renderer.instance.export('webp', options);
  return renderer.instance.export('jpg', options);
}
